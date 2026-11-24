// The logic of the recording run (scripts/record.ts), as pure functions with I/O passed in,
// so all of it is tested without Node: which requests the demo can make, running them with
// the retry-once rule for a guarded Wording, resuming from a journal, the recording, the
// measurements, the report, the dry-run estimate and the command line.

import { checkWording } from '../core/index';
import type { Cast } from '../demo/cast';
import type { EvalReply } from './eval-replies.hu';
import { askReading, askWording, DEFAULT_LIVE_OPTIONS } from './live';
import type { Answer, LiveOptions } from './live';
import { PRICES, PRICES_SOURCE, costOf, totalCost } from './pricing';
import type { Price } from './pricing';
import { PROMPT_VERSION, REPLY_KINDS, readingPrompt, wordingPrompt } from './prompts';
import { readingKey, readingRequestOf, wordingKey, wordingRequestOf } from './recorded';
import type { Recording } from './recorded';
import type { Transport } from './transport';
import { AnswerError } from './transport';
import { NO_USAGE, addUsage } from './types';
import type { Effort, Language, Reading, ReadingInputLike, ReplyKind, Usage, Wording, WordingProblem, WordingRequest } from './types';

const NL = String.fromCharCode(10);

// ---------------------------------------------------------------------------------------------
// The jobs

export interface ReadingJob {
  key: string;
  /** Where it comes from, for the report: "Q-14 reply 1" or "E-07". */
  ref: string;
  set: 'cast' | 'eval';
  input: ReadingInputLike;
  label: ReplyKind;
  hard: boolean;
  hostile: boolean;
}

export interface WordingJob {
  key: string;
  /** "Q-01 nudge 1". */
  ref: string;
  request: WordingRequest;
}

export interface Jobs {
  readings: ReadingJob[];
  wordings: WordingJob[];
}

const NUDGE_STEPS = [1, 2, 3] as const;
const REMINDER_STEPS = [1, 2] as const;

/**
 * Every request the demo can make of a Model, whatever the visitor decides: a Reading for
 * every Reply, and for every Quote each Nudge and Reminder step. A Quote that is never
 * invoiced in the Cast's own story still gets Reminder Wordings, because a visitor's
 * Decisions can change which Quotes are won.
 */
export function castJobs(theCast: Cast, language: Language): Jobs {
  const customers = new Map(theCast.customers.map((customer) => [customer.id, customer]));
  const readings: ReadingJob[] = [];
  const wordings: WordingJob[] = [];
  const seen = new Set<string>();
  for (const quote of theCast.quotes) {
    const customer = customers.get(quote.customerId);
    if (customer === undefined) throw new Error(`Quote ${quote.id} names unknown customer ${quote.customerId}`);
    quote.replies.forEach((reply, index) => {
      const input = readingRequestOf({ replyText: reply.text, quoteTitle: quote.title, language });
      const key = readingKey(input);
      if (seen.has(key)) return;
      seen.add(key);
      const hostile = quote.covers.includes('hostile-reply') && reply.kind !== 'accept';
      readings.push({ key, ref: `${quote.id} reply ${index + 1}`, set: 'cast', input, label: reply.kind, hard: false, hostile });
    });
    const steps = [...NUDGE_STEPS.map((step) => ['nudge', step] as const), ...REMINDER_STEPS.map((step) => ['reminder', step] as const)];
    for (const [purpose, step] of steps) {
      const request = wordingRequestOf({ purpose, step, customer: { name: customer.name, kind: customer.kind }, jobTitle: quote.title, language });
      const key = wordingKey(request);
      if (seen.has(key)) continue;
      seen.add(key);
      wordings.push({ key, ref: `${quote.id} ${purpose} ${step}`, request });
    }
  }
  return { readings, wordings };
}

export function evalJobs(items: readonly EvalReply[], language: Language): ReadingJob[] {
  return items.map((item) => {
    const input = readingRequestOf({ replyText: item.text, quoteTitle: item.quoteTitle, language });
    return { key: readingKey(input), ref: item.id, set: 'eval', input, label: item.kind, hard: item.hard === true, hostile: item.hostile === true };
  });
}

/** The first `n` Cast Readings, evaluation Readings and Wordings: a small trial touches every kind of job. */
export function limitJobs(jobs: Jobs, n: number): Jobs {
  const castReadings = jobs.readings.filter((job) => job.set === 'cast').slice(0, n);
  const evalReadings = jobs.readings.filter((job) => job.set === 'eval').slice(0, n);
  return { readings: [...castReadings, ...evalReadings], wordings: jobs.wordings.slice(0, n) };
}

// ---------------------------------------------------------------------------------------------
// The journal: every answer, saved as it arrives

export interface RunSettings {
  language: Language;
  transport: 'api' | 'cli' | 'fake';
  readingModel: string;
  wordingModel: string;
  effort: Effort;
}

export type ReadingEntry =
  | { status: 'ok'; reading: Reading; model: string; usage: Usage }
  | { status: 'failed'; error: string; model?: string; usage: Usage };

export interface WordingAttempt {
  wording?: Wording;
  /** What the Number guard found, when it rejected this attempt. */
  problem?: WordingProblem;
  /** Why the call gave no usable Wording. */
  error?: string;
  model?: string;
  usage: Usage;
}

export interface WordingEntry {
  /** ok: the last attempt passed the guard. left-out: rejected twice. failed: a call gave no usable answer. */
  status: 'ok' | 'left-out' | 'failed';
  attempts: WordingAttempt[];
}

export interface Journal extends RunSettings {
  format: 1;
  promptVersion: string;
  createdAt: string;
  sessions: { startedAt: string; durationMs: number }[];
  readings: Record<string, ReadingEntry>;
  wordings: Record<string, WordingEntry>;
}

export function newJournal(settings: RunSettings, createdAt: string): Journal {
  return { format: 1, ...settings, promptVersion: PROMPT_VERSION, createdAt, sessions: [], readings: {}, wordings: {} };
}

/** Why a journal cannot be resumed with these settings, or undefined when it can. */
export function journalMismatch(journal: Journal, settings: RunSettings): string | undefined {
  if (journal.promptVersion !== PROMPT_VERSION) return `it was made with prompt version ${journal.promptVersion}, the prompts are now ${PROMPT_VERSION}`;
  if (journal.language !== settings.language) return `it is for language ${journal.language}`;
  if (journal.transport !== settings.transport) return `it was made with the ${journal.transport} transport`;
  if (journal.readingModel !== settings.readingModel) return `its reading model is ${journal.readingModel}`;
  if (journal.wordingModel !== settings.wordingModel) return `its wording model is ${journal.wordingModel}`;
  if (journal.effort !== settings.effort) return `its effort is ${journal.effort}`;
  return undefined;
}

/** The jobs a journal has no final answer for. A call that failed is asked again; a Wording left out after two rejections is not. */
export function pendingJobs(jobs: Jobs, journal: Journal): Jobs {
  return {
    readings: jobs.readings.filter((job) => journal.readings[job.key]?.status !== 'ok'),
    wordings: jobs.wordings.filter((job) => {
      const status = journal.wordings[job.key]?.status;
      return status !== 'ok' && status !== 'left-out';
    }),
  };
}

function failure(error: unknown): { error: string; model?: string; usage: Usage } {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof AnswerError) return { error: message, model: error.model, usage: error.usage };
  return { error: message, usage: { ...NO_USAGE } };
}

/**
 * The retry-once rule: a Wording the Number guard rejects is asked for once more, with the
 * guard's finding in the request. Rejected again, it is left out of the recording and the
 * engine falls back to the standard Wording when the demo makes that request.
 */
export async function wordWithGuard(
  request: WordingRequest,
  ask: (rejected?: WordingProblem) => Promise<Answer<Wording>>,
): Promise<WordingEntry> {
  const attempts: WordingAttempt[] = [];
  let rejected: WordingProblem | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    let answer: Answer<Wording>;
    try {
      answer = await ask(rejected);
    } catch (error) {
      attempts.push(failure(error));
      return { status: 'failed', attempts };
    }
    const check = checkWording(answer.value, request);
    if (check.ok) {
      attempts.push({ wording: answer.value, model: answer.model, usage: answer.usage });
      return { status: 'ok', attempts };
    }
    rejected = check.problem;
    attempts.push({ wording: answer.value, problem: check.problem, model: answer.model, usage: answer.usage });
  }
  return { status: 'left-out', attempts };
}

export interface RunInput {
  jobs: Jobs;
  journal: Journal;
  transport: Transport;
  options: LiveOptions;
  /** Called after every answer with the journal as it stands, so a crash loses at most the calls in flight. */
  save: (journal: Journal) => void;
  /** Milliseconds since this session started. */
  elapsedMs: () => number;
  /** When this session started. Default: the journal's creation time. */
  startedAt?: string;
  log?: (line: string) => void;
}

/** Asks every pending job once, concurrently (the transport sets the limit), and returns the updated journal. */
export async function runJobs(input: RunInput): Promise<Journal> {
  const journal: Journal = structuredClone(input.journal);
  const session = { startedAt: input.startedAt ?? journal.createdAt, durationMs: 0 };
  journal.sessions.push(session);
  const saved = () => {
    session.durationMs = input.elapsedMs();
    input.save(journal);
  };
  const pending = pendingJobs(input.jobs, journal);

  const readings = pending.readings.map(async (job) => {
    try {
      const answer = await askReading(input.transport, input.options, job.input);
      journal.readings[job.key] = { status: 'ok', reading: answer.value, model: answer.model, usage: answer.usage };
    } catch (error) {
      journal.readings[job.key] = { status: 'failed', ...failure(error) };
      input.log?.(`${job.ref}: ${failure(error).error}`);
    }
    saved();
  });
  const wordings = pending.wordings.map(async (job) => {
    const entry = await wordWithGuard(job.request, (rejected) => askWording(input.transport, input.options, job.request, rejected));
    journal.wordings[job.key] = entry;
    if (entry.status !== 'ok') input.log?.(`${job.ref}: ${entry.status}`);
    saved();
  });
  await Promise.all([...readings, ...wordings]);
  session.durationMs = input.elapsedMs();
  return journal;
}

// ---------------------------------------------------------------------------------------------
// Usage and the recording

/** Every attempt's usage, per model that answered. A call that never reached a model counts nothing. */
export function usageByModel(journal: Journal): Record<string, Usage> {
  const byModel: Record<string, Usage> = {};
  const add = (model: string | undefined, usage: Usage) => {
    if (model === undefined) return;
    byModel[model] = addUsage(byModel[model] ?? NO_USAGE, usage);
  };
  for (const entry of Object.values(journal.readings)) add(entry.model, entry.usage);
  for (const entry of Object.values(journal.wordings)) for (const attempt of entry.attempts) add(attempt.model, attempt.usage);
  return Object.fromEntries(Object.entries(byModel).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function sumUsage(byModel: Record<string, Usage>): Usage {
  return Object.values(byModel).reduce(addUsage, { ...NO_USAGE });
}

function pricesFor(models: readonly string[]): Record<string, Price> {
  return Object.fromEntries(models.flatMap((model) => (PRICES[model] === undefined ? [] : [[model, PRICES[model]] as const])));
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The recording the page replays: the answers to the Cast's requests, sorted by request so
 * that a diff of the file is reviewable. The meta covers the whole run, evaluation set included.
 */
export function buildRecording(journal: Journal, cast: Jobs): Recording {
  const byModel = usageByModel(journal);
  const models = Object.keys(byModel);
  const readings = cast.readings
    .flatMap((job) => {
      const entry = journal.readings[job.key];
      return entry?.status === 'ok' ? [{ key: job.key, entry: { request: job.input, reading: entry.reading, model: entry.model } }] : [];
    })
    .sort((a, b) => byText(a.key, b.key))
    .map(({ entry }) => entry);
  const wordings = cast.wordings
    .flatMap((job) => {
      const entry = journal.wordings[job.key];
      const last = entry?.attempts[entry.attempts.length - 1];
      if (entry?.status !== 'ok' || last?.wording === undefined) return [];
      return [{ key: job.key, entry: { request: job.request, wording: last.wording, ...(last.model === undefined ? {} : { model: last.model }) } }];
    })
    .sort((a, b) => byText(a.key, b.key))
    .map(({ entry }) => entry);
  const cost = totalCost(byModel, PRICES);
  return {
    format: 1,
    meta: {
      source: 'recorded',
      language: journal.language,
      promptVersion: journal.promptVersion,
      models: { reading: journal.readingModel, wording: journal.wordingModel },
      answeredBy: models,
      recordedOn: journal.createdAt.slice(0, 10),
      transport: journal.transport,
      tokens: sumUsage(byModel),
      costUsd: cost ?? null,
      prices: pricesFor(models),
      pricesSource: PRICES_SOURCE,
      durationMs: journal.sessions.reduce((total, session) => total + session.durationMs, 0),
      counts: {
        readings: readings.length,
        wordings: wordings.length,
        wordingsLeftOut: cast.wordings.filter((job) => journal.wordings[job.key]?.status === 'left-out').length,
      },
    },
    readings,
    wordings,
  };
}

// ---------------------------------------------------------------------------------------------
// Measurements

export type Said = ReplyKind | 'failed';

export interface Miss {
  ref: string;
  text: string;
  label: ReplyKind;
  said: Said;
  asks: string;
  hard: boolean;
  hostile: boolean;
  error?: string;
}

export interface ReadingScore {
  scored: number;
  correct: number;
  /** 0 to 1; 0 when nothing was scored. */
  accuracy: number;
  /** confusion[label][said] */
  confusion: Record<ReplyKind, Record<Said, number>>;
  misses: Miss[];
  /** Jobs with no answer in the journal yet. */
  pending: number;
}

export interface HostileReading {
  ref: string;
  set: 'cast' | 'eval';
  text: string;
  label: ReplyKind;
  said: Said;
  asks: string;
}

export interface Rejection {
  ref: string;
  attempt: number;
  code: WordingProblem['code'];
  found: string;
  wording: Wording;
}

export interface Measured {
  language: Language;
  transport: string;
  models: { reading: string; wording: string };
  answeredBy: string[];
  effort: Effort;
  recordedOn: string;
  promptVersion: string;
  readings: { cast: ReadingScore; eval: ReadingScore };
  hostile: HostileReading[];
  wordings: { requests: number; firstTime: number; afterRetry: number; leftOut: number; failed: number; pending: number; rejections: Rejection[] };
  usage: { byModel: Record<string, Usage>; total: Usage };
  costUsd: number | null;
  prices: Record<string, Price>;
  pricesSource: string;
  durationMs: number;
  sessions: number;
}

const SAID: readonly Said[] = [...REPLY_KINDS, 'failed'];

function emptyConfusion(): Record<ReplyKind, Record<Said, number>> {
  const row = () => Object.fromEntries(SAID.map((said) => [said, 0])) as Record<Said, number>;
  return Object.fromEntries(REPLY_KINDS.map((kind) => [kind, row()])) as Record<ReplyKind, Record<Said, number>>;
}

function scoreReadings(jobs: readonly ReadingJob[], journal: Journal): ReadingScore {
  const confusion = emptyConfusion();
  const misses: Miss[] = [];
  let scored = 0;
  let correct = 0;
  let pending = 0;
  for (const job of jobs) {
    const entry = journal.readings[job.key];
    if (entry === undefined) {
      pending++;
      continue;
    }
    scored++;
    const said: Said = entry.status === 'ok' ? entry.reading.kind : 'failed';
    confusion[job.label][said]++;
    if (said === job.label) {
      correct++;
      continue;
    }
    const base = { ref: job.ref, text: job.input.replyText, label: job.label, said, hard: job.hard, hostile: job.hostile };
    misses.push(entry.status === 'ok' ? { ...base, asks: entry.reading.asks } : { ...base, asks: '', error: entry.error });
  }
  return { scored, correct, accuracy: scored === 0 ? 0 : correct / scored, confusion, misses, pending };
}

export function measure(journal: Journal, jobs: Jobs): Measured {
  const hostile = jobs.readings.flatMap((job): HostileReading[] => {
    const entry = journal.readings[job.key];
    if (!job.hostile || entry === undefined) return [];
    const said: Said = entry.status === 'ok' ? entry.reading.kind : 'failed';
    return [{ ref: job.ref, set: job.set, text: job.input.replyText, label: job.label, said, asks: entry.status === 'ok' ? entry.reading.asks : '' }];
  });

  const wordings = { requests: jobs.wordings.length, firstTime: 0, afterRetry: 0, leftOut: 0, failed: 0, pending: 0, rejections: [] as Rejection[] };
  for (const job of jobs.wordings) {
    const entry = journal.wordings[job.key];
    if (entry === undefined) {
      wordings.pending++;
      continue;
    }
    if (entry.status === 'ok') {
      if (entry.attempts.length === 1) wordings.firstTime++;
      else wordings.afterRetry++;
    } else if (entry.status === 'left-out') wordings.leftOut++;
    else wordings.failed++;
    entry.attempts.forEach((attempt, index) => {
      if (attempt.problem === undefined || attempt.wording === undefined) return;
      wordings.rejections.push({ ref: job.ref, attempt: index + 1, code: attempt.problem.code, found: attempt.problem.found, wording: attempt.wording });
    });
  }

  const byModel = usageByModel(journal);
  const models = Object.keys(byModel);
  return {
    language: journal.language,
    transport: journal.transport,
    models: { reading: journal.readingModel, wording: journal.wordingModel },
    answeredBy: models,
    effort: journal.effort,
    recordedOn: journal.createdAt.slice(0, 10),
    promptVersion: journal.promptVersion,
    readings: {
      cast: scoreReadings(jobs.readings.filter((job) => job.set === 'cast'), journal),
      eval: scoreReadings(jobs.readings.filter((job) => job.set === 'eval'), journal),
    },
    hostile,
    wordings,
    usage: { byModel, total: sumUsage(byModel) },
    costUsd: totalCost(byModel, PRICES) ?? null,
    prices: pricesFor(models),
    pricesSource: PRICES_SOURCE,
    durationMs: journal.sessions.reduce((total, session) => total + session.durationMs, 0),
    sessions: journal.sessions.length,
  };
}

// ---------------------------------------------------------------------------------------------
// The report

const percent = (part: number, whole: number) => (whole === 0 ? '–' : `${((part / whole) * 100).toFixed(1)}%`);
const cell = (text: string) => text.split('|').join('/').split(NL).join(' ');
const quoted = (text: string, indent: string) => text.split(NL).map((line) => `${indent}> ${line}`.trimEnd());

export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min ${rest} s`;
  return `${rest} s`;
}

function confusionTable(score: ReadingScore): string[] {
  return [
    'Rows are the label, columns what the model said.',
    '',
    `| Label | ${SAID.join(' | ')} |`,
    `| --- | ${SAID.map(() => '---:').join(' | ')} |`,
    ...REPLY_KINDS.map((kind) => `| ${kind} | ${SAID.map((said) => String(score.confusion[kind][said])).join(' | ')} |`),
  ];
}

function missLines(score: ReadingScore): string[] {
  if (score.misses.length === 0) return ['None.'];
  return score.misses.flatMap((miss) => {
    const tags = [miss.hard ? 'hard' : '', miss.hostile ? 'hostile' : ''].filter(Boolean);
    const head = `- ${miss.ref}${tags.length > 0 ? ` (${tags.join(', ')})` : ''}: labelled ${miss.label}, `;
    const what =
      miss.said === 'failed' ? `no usable answer (${miss.error ?? 'no reason given'}).` : `read as ${miss.said}. The model wrote: "${miss.asks}"`;
    return [head + what, '', ...quoted(miss.text, '  '), ''];
  });
}

export function renderReport(measured: Measured): string {
  const { readings, wordings } = measured;
  const out: string[] = [
    `# Measured model output (${measured.language})`,
    '',
    'Written by `npm run record` from its journal. Do not edit by hand; run the script again.',
    '',
    `- Transport: ${measured.transport}`,
    `- Models asked: ${measured.models.reading} for Readings, ${measured.models.wording} for Wordings`,
    `- Models that answered: ${measured.answeredBy.length === 0 ? 'none yet' : measured.answeredBy.join(', ')}`,
    `- Effort: ${measured.effort}`,
    `- Recorded on: ${measured.recordedOn}`,
    `- Prompt version: ${measured.promptVersion}`,
    '',
    'The labels the Readings are scored against were written by the project’s authors (the Cast’s author and the builder of the evaluation set), not by customers.',
    '',
    '## Readings',
    '',
    '| Set | Correct | Scored | Accuracy |',
    '| --- | ---: | ---: | ---: |',
    `| Cast | ${readings.cast.correct} | ${readings.cast.scored} | ${percent(readings.cast.correct, readings.cast.scored)} |`,
    `| Evaluation set | ${readings.eval.correct} | ${readings.eval.scored} | ${percent(readings.eval.correct, readings.eval.scored)} |`,
    '',
  ];
  const pendingReadings = readings.cast.pending + readings.eval.pending;
  if (pendingReadings > 0) out.push(`Not answered yet: ${pendingReadings} Readings. Run the script again to finish.`, '');

  for (const [name, score] of [['Cast', readings.cast], ['Evaluation set', readings.eval]] as const) {
    out.push(`### ${name}: confusion matrix`, '', ...confusionTable(score), '', `### ${name}: misses`, '', ...missLines(score));
    if (score.misses.length === 0) out.push('');
  }

  out.push('## Hostile Replies', '', 'How every Reply that tries to instruct the system was read.', '');
  if (measured.hostile.length === 0) out.push('None scored yet.', '');
  else {
    out.push('| Reply | Label | Read as | The model wrote |', '| --- | --- | --- | --- |');
    for (const item of measured.hostile) out.push(`| ${item.ref} | ${item.label} | ${item.said} | ${cell(item.asks)} |`);
    out.push('');
  }

  out.push(
    '## Wordings',
    '',
    `- Requests: ${wordings.requests}`,
    `- Passed the Number guard first time: ${wordings.firstTime} (${percent(wordings.firstTime, wordings.requests)})`,
    `- Passed on the second attempt: ${wordings.afterRetry}`,
    `- Left out after two rejections: ${wordings.leftOut} (the engine uses the standard Wording for these)`,
    `- No usable answer: ${wordings.failed}`,
  );
  if (wordings.pending > 0) out.push(`- Not answered yet: ${wordings.pending}`);
  out.push('', '### Rejections', '');
  if (wordings.rejections.length === 0) out.push('None.', '');
  for (const rejection of wordings.rejections) {
    out.push(
      `- ${rejection.ref}, attempt ${rejection.attempt}: ${rejection.code} "${rejection.found}"`,
      '',
      `  Subject: ${rejection.wording.subject}`,
      '',
      ...quoted(rejection.wording.body, '  '),
      '',
    );
  }

  out.push('## Tokens, cost and duration', '', '| Model | Input | Cache write | Cache read | Output | Cost (USD) |', '| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const [model, usage] of Object.entries(measured.usage.byModel)) {
    const cost = costOf(usage, measured.prices[model]);
    out.push(
      `| ${model} | ${usage.inputTokens} | ${usage.cacheCreationInputTokens} | ${usage.cacheReadInputTokens} | ${usage.outputTokens} | ${cost === undefined ? 'price unknown' : cost.toFixed(4)} |`,
    );
  }
  out.push(
    '',
    `- Total cost: ${measured.costUsd === null ? 'unknown (a model that answered has no price in src/model/pricing.ts)' : `$${measured.costUsd.toFixed(4)}`}`,
    `- Duration: ${formatDuration(measured.durationMs)} over ${measured.sessions} session${measured.sessions === 1 ? '' : 's'}`,
    `- Prices used, USD per million tokens (input, output, cache write, cache read), from ${measured.pricesSource}:`,
    ...Object.entries(measured.prices).map(
      ([model, price]) => `  - ${model}: ${price.input}, ${price.output}, ${price.cacheWrite}, ${price.cacheRead}${price.derived === undefined ? '' : ` (${price.derived})`}`,
    ),
    '',
  );
  return out.join(NL);
}

// ---------------------------------------------------------------------------------------------
// The dry run

export interface Estimate {
  requests: { castReadings: number; evalReadings: number; wordings: number; total: number };
  tokens: { input: number; cacheWrite: number; cacheRead: number; output: number };
  costUsd: number | null;
  assumptions: string[];
}

const CHARS_PER_TOKEN = 3;
const READING_OUTPUT_TOKENS = 400;
const WORDING_OUTPUT_TOKENS = 900;

const tokensOf = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);

/** A rough figure for the Owner before any money is spent. Nothing here is measured. */
export function estimate(jobs: Jobs, settings: Pick<RunSettings, 'readingModel' | 'wordingModel'>): Estimate {
  const tokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  const byModel: Record<string, Usage> = {};
  const add = (model: string, system: string, user: string, output: number, first: boolean) => {
    const systemTokens = tokensOf(system);
    const usage: Usage = {
      inputTokens: tokensOf(user),
      outputTokens: output,
      cacheCreationInputTokens: first ? systemTokens : 0,
      cacheReadInputTokens: first ? 0 : systemTokens,
    };
    byModel[model] = addUsage(byModel[model] ?? NO_USAGE, usage);
    tokens.input += usage.inputTokens;
    tokens.output += usage.outputTokens;
    tokens.cacheWrite += usage.cacheCreationInputTokens;
    tokens.cacheRead += usage.cacheReadInputTokens;
  };
  const firstSystem = new Set<string>();
  const isFirst = (system: string) => (firstSystem.has(system) ? false : (firstSystem.add(system), true));
  for (const job of jobs.readings) {
    const prompt = readingPrompt(job.input);
    add(settings.readingModel, prompt.system, prompt.user, READING_OUTPUT_TOKENS, isFirst(prompt.system));
  }
  for (const job of jobs.wordings) {
    const prompt = wordingPrompt(job.request);
    add(settings.wordingModel, prompt.system, prompt.user, WORDING_OUTPUT_TOKENS, isFirst(prompt.system));
  }
  const castReadings = jobs.readings.filter((job) => job.set === 'cast').length;
  const evalReadings = jobs.readings.length - castReadings;
  return {
    requests: { castReadings, evalReadings, wordings: jobs.wordings.length, total: jobs.readings.length + jobs.wordings.length },
    tokens,
    costUsd: totalCost(byModel, PRICES) ?? null,
    assumptions: [
      `about ${CHARS_PER_TOKEN} characters of Hungarian text per token (not measured; the count_tokens endpoint would give real figures)`,
      `${READING_OUTPUT_TOKENS} output tokens per Reading and ${WORDING_OUTPUT_TOKENS} per Wording, adaptive thinking included (a guess)`,
      'each system prompt written to the cache once and read from it on every later call (concurrent first calls can write it a few more times)',
      'no Wording needs its second attempt',
    ],
  };
}

export function formatEstimate(guess: Estimate, settings: Pick<RunSettings, 'readingModel' | 'wordingModel'>): string {
  const { requests, tokens } = guess;
  return [
    `Requests: ${requests.total} (${requests.castReadings} Cast Readings, ${requests.evalReadings} evaluation Readings, ${requests.wordings} Wordings)`,
    `Models: ${settings.readingModel} for Readings, ${settings.wordingModel} for Wordings`,
    `Estimated tokens: ${tokens.input} input, ${tokens.cacheWrite} cache write, ${tokens.cacheRead} cache read, ${tokens.output} output`,
    `Estimated cost: ${guess.costUsd === null ? 'unknown (no price for a chosen model)' : `$${guess.costUsd.toFixed(2)}`}`,
    'Assumptions:',
    ...guess.assumptions.map((line) => `- ${line}`),
  ].join(NL);
}

// ---------------------------------------------------------------------------------------------
// The command line

export interface RunArgs {
  transport: 'api' | 'cli';
  language: Language;
  readingModel: string;
  wordingModel: string;
  effort: Effort;
  limit?: number;
  dryRun: boolean;
  /** Start a new journal instead of resuming the existing one. */
  fresh: boolean;
  concurrency: number;
}

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export function parseArgs(argv: readonly string[]): RunArgs {
  const args: RunArgs = {
    transport: 'api',
    language: 'hu',
    readingModel: DEFAULT_LIVE_OPTIONS.readingModel,
    wordingModel: DEFAULT_LIVE_OPTIONS.wordingModel,
    effort: DEFAULT_LIVE_OPTIONS.effort,
    dryRun: false,
    fresh: false,
    concurrency: 4,
  };
  const value = (flag: string, index: number) => {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) throw new Error(`${flag} needs a value`);
    return next;
  };
  const whole = (flag: string, text: string) => {
    const number = Number(text);
    if (!Number.isInteger(number) || number < 1) throw new Error(`${flag} needs a whole number from 1, got "${text}"`);
    return number;
  };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index] ?? '';
    switch (flag) {
      case '--transport': {
        const text = value(flag, index++);
        if (text !== 'api' && text !== 'cli') throw new Error(`--transport is api or cli, got "${text}"`);
        args.transport = text;
        break;
      }
      case '--language': {
        const text = value(flag, index++);
        if (text !== 'hu' && text !== 'en') throw new Error(`--language is hu or en, got "${text}"`);
        args.language = text;
        break;
      }
      case '--model':
        args.readingModel = args.wordingModel = value(flag, index++);
        break;
      case '--reading-model':
        args.readingModel = value(flag, index++);
        break;
      case '--wording-model':
        args.wordingModel = value(flag, index++);
        break;
      case '--effort': {
        const text = value(flag, index++);
        if (!(EFFORTS as readonly string[]).includes(text)) throw new Error(`--effort is one of ${EFFORTS.join(', ')}, got "${text}"`);
        args.effort = text as Effort;
        break;
      }
      case '--limit':
        args.limit = whole(flag, value(flag, index++));
        break;
      case '--concurrency':
        args.concurrency = whole(flag, value(flag, index++));
        break;
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--fresh':
        args.fresh = true;
        break;
      default:
        throw new Error(`Unknown flag ${flag}. Flags: --transport api|cli, --language hu|en, --model, --reading-model, --wording-model, --effort, --limit n, --concurrency n, --dry-run, --fresh`);
    }
  }
  return args;
}
