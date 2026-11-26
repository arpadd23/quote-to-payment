// npm run record -- --max-usd amount [--transport api|cli] [--language hu|en] [--model id]
//   [--reading-model id] [--wording-model id] [--effort level] [--limit n] [--concurrency n]
//   [--fresh]
// npm run record -- --dry-run [--max-usd amount] [...]
//
// Asks a real model for every Reading and Wording the demo can make, plus a Reading for every
// item of the evaluation set; saves each answer to a journal as it arrives (a second run
// resumes from it); then writes the recording the page replays, the measurements, and a
// readable report. Every call goes out behind the spending cap that --max-usd sets (required
// unless --dry-run; src/model/budget.ts). The logic is in src/model/run.ts; this file only
// does the I/O.
//
// The API key is read from ANTHROPIC_API_KEY and handed to the transport. It is never
// printed and never written to a file.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';
import { cast } from '../src/demo/cast';
import { cliTransport } from '../src/model/cli-transport';
import { EVAL_REPLIES_HU } from '../src/model/eval-replies.hu';
import { withSpendingCap } from '../src/model/budget';
import type { SpendingCap } from '../src/model/budget';
import {
  buildRecording,
  castJobs,
  dryRunLines,
  estimate,
  evalJobs,
  formatEstimate,
  journalMismatch,
  journalSpentUsd,
  limitJobs,
  measure,
  newJournal,
  parseArgs,
  pendingJobs,
  recordSession,
  renderReport,
} from '../src/model/run';
import type { Jobs, Journal, RunArgs, RunSettings } from '../src/model/run';
import { apiTransport } from '../src/model/transport';
import type { Transport } from '../src/model/transport';
import { resolveClaude, runProcess } from './process-runner';

const NL = String.fromCharCode(10);

function writeAtomically(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, text, 'utf8');
  renameSync(temporary, path);
}

const writeJson = (path: string, value: unknown) => writeAtomically(path, JSON.stringify(value, null, 2) + NL);

function stop(message: string): never {
  console.error(message);
  process.exit(2);
}

/** The transport behind the cap. The Messages API transport checks the cap before every attempt, retries included. */
function transportFor(args: RunArgs, cap: SpendingCap): Transport {
  if (args.transport === 'cli') return withSpendingCap(cliTransport({ run: runProcess, command: resolveClaude() }), cap);
  const key = process.env['ANTHROPIC_API_KEY'];
  if (key === undefined || key.trim() === '') {
    stop('ANTHROPIC_API_KEY is not set: set it in this shell to your Anthropic API key, or record through Claude Code with --transport cli.');
  }
  return apiTransport({ apiKey: key, cap, log: (line) => console.error(line) });
}

async function main(): Promise<void> {
  let args: RunArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    stop(error instanceof Error ? error.message : String(error));
  }
  const language = args.language;
  const settings: RunSettings = {
    language,
    transport: args.transport,
    readingModel: args.readingModel,
    wordingModel: args.wordingModel,
    effort: args.effort,
  };

  const castSide = castJobs(cast, language);
  // Only a Hungarian evaluation set exists so far (slice 10 adds the English cast).
  const evaluation = evalJobs(language === 'hu' ? EVAL_REPLIES_HU : [], language);
  const all: Jobs = { readings: [...castSide.readings, ...evaluation], wordings: castSide.wordings };
  const asked = args.limit === undefined ? all : limitJobs(all, args.limit);

  const paths = {
    journal: `src/model/recorded/journal.${language}.json`,
    recording: `src/model/recorded/${language}.json`,
    measured: `src/model/recorded/measured.${language}.json`,
    report: language === 'hu' ? 'docs/measured.md' : `docs/measured.${language}.md`,
  };

  let journal: Journal = newJournal(settings, new Date().toISOString());
  if (existsSync(paths.journal) && !args.fresh) {
    const previous = JSON.parse(readFileSync(paths.journal, 'utf8')) as Journal;
    const mismatch = journalMismatch(previous, settings);
    if (mismatch !== undefined) {
      stop(`The journal ${paths.journal} cannot be resumed: ${mismatch}. Run again with --fresh to start a new one (it replaces the old journal).`);
    }
    journal = previous;
  }

  const pending = pendingJobs(asked, journal);
  if (args.dryRun) {
    console.log(formatEstimate(estimate(pending, settings), settings));
    const options = { readingModel: args.readingModel, wordingModel: args.wordingModel, effort: args.effort };
    const lines = dryRunLines({
      jobs: pending,
      options,
      concurrency: args.concurrency,
      spentUsd: journalSpentUsd(journal),
      ...(args.maxUsd === undefined ? {} : { capUsd: args.maxUsd }),
    });
    for (const line of lines) console.log(line);
    const done = asked.readings.length + asked.wordings.length - (pending.readings.length + pending.wordings.length);
    if (done > 0) console.log(`Already answered in ${paths.journal}: ${done}`);
    console.log('Dry run: nothing was sent.');
    return;
  }

  const started = performance.now();
  let answered = 0;
  const outcome = await recordSession({
    args,
    jobs: asked,
    journal,
    connect: (cap) => transportFor(args, cap),
    save: (current) => {
      writeJson(paths.journal, current);
      answered++;
      if (answered % 10 === 0) console.log(`${answered} answered`);
    },
    elapsedMs: () => performance.now() - started,
    startedAt: new Date().toISOString(),
    log: (line) => console.error(line),
    print: (line) => console.log(line),
  });
  if (outcome.exitCode === 2) {
    for (const line of outcome.lines) console.error(line);
    process.exit(2);
  }
  journal = outcome.journal;
  writeJson(paths.journal, journal);

  const measured = measure(journal, all);
  writeJson(paths.measured, measured);
  writeAtomically(paths.report, renderReport(measured));
  console.log(`Wrote ${paths.measured} and ${paths.report}.`);

  // The page replays the recording as it is, so it is written only once every Cast request
  // has a final answer; a partial trial must not replace a complete recording.
  const castLeft = pendingJobs({ readings: castSide.readings, wordings: castSide.wordings }, journal);
  const left = castLeft.readings.length + castLeft.wordings.length;
  if (left > 0) {
    console.log(`Not writing ${paths.recording}: ${left} Cast requests have no final answer yet. Run the script again to finish.`);
  } else {
    const recording = buildRecording(journal, castSide);
    writeJson(paths.recording, recording);
    const cost = recording.meta.costUsd === null ? 'unknown' : `$${recording.meta.costUsd.toFixed(4)}`;
    console.log(
      `Wrote ${paths.recording}: ${recording.meta.counts.readings} Readings, ${recording.meta.counts.wordings} Wordings, ${recording.meta.counts.wordingsLeftOut} left out. Cost ${cost}.`,
    );
  }

  // Last, after the journal and the report are on disk: ACTUAL COST, and STOPPED AT SPENDING CAP when the cap stopped the run.
  for (const line of outcome.lines) console.log(line);
  process.exitCode = outcome.exitCode;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
