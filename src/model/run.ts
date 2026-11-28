// The logic of the recording run (scripts/record.ts), as pure functions with I/O passed in,
// so all of it is tested without Node: which requests the demo can make, running them with
// the retry-once rule for a guarded Wording, resuming from a journal, the recording, the
// measurements, the report, the dry-run estimate and the command line.

import { checkWording } from '../core/index';
import type { WordingProblemCode } from '../core/types';
import type { Cast } from '../demo/cast';
import { SpendingCapReached, reservationUsd, spendingCap } from './budget';
import type { SpendingCap } from './budget';
import type { EvalReply } from './eval-replies.hu';
import { askReading, askWording, DEFAULT_LIVE_OPTIONS, readingCall, wordingCall } from './live';
import type { Answer, LiveOptions } from './live';
import { PRICES, PRICES_SOURCE, callCostUsd, costOf, totalCost } from './pricing';
import type { Price } from './pricing';
import { PROMPT_VERSION, REPLY_KINDS, readingPrompt, wordingPrompt } from './prompts';
import { readingKey, readingRequestOf, wordingKey, wordingRequestOf } from './recorded';
import type { Recording } from './recorded';
import type { Transport, TransportCall } from './transport';
import { AnswerError, withConcurrency } from './transport';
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
  /** What the Wording check found, when it rejected this attempt. */
  problem?: WordingProblem;
  /** Why the call gave no usable Wording. */
  error?: string;
  model?: string;
  usage: Usage;
}

export interface WordingEntry {
  /**
   * ok: the last attempt passed the Wording check. rejected-twice: the Wording check rejected
   * both attempts; the recording keeps the last one. failed: a call gave no usable answer.
   */
  status: 'ok' | 'rejected-twice' | 'failed';
  attempts: WordingAttempt[];
}

export interface Journal extends RunSettings {
  format: 1;
  promptVersion: string;
  createdAt: string;
  sessions: { startedAt: string; durationMs: number }[];
  readings: Record<string, ReadingEntry>;
  wordings: Record<string, WordingEntry>;
  /** The billed calls of answers a later session asked again and replaced, so their cost is never lost. */
  superseded?: { model?: string; usage: Usage }[];
  /**
   * Dollars the spending cap counted with no usage figure behind them: the reservation of a
   * call whose outcome is unknown (a timeout), or of a fallback beyond its top-level usage.
   */
  unitemisedUsd?: number;
}

/** Every billed call in the journal: each Reading, each Wording attempt, and each replaced answer. */
function billedCalls(journal: Journal): { model?: string; usage: Usage }[] {
  return [
    ...Object.values(journal.readings),
    ...Object.values(journal.wordings).flatMap((entry) => entry.attempts),
    ...(journal.superseded ?? []),
  ];
}

const isEmpty = (usage: Usage) => usage.inputTokens + usage.outputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens === 0;

/** What the journal's calls cost from their usage figures, each on the rate card its prompt length selects; undefined if a model in it has no price. */
export function journalCostUsd(journal: Journal): number | undefined {
  let total = 0;
  for (const call of billedCalls(journal)) {
    if (isEmpty(call.usage)) continue;
    const price = call.model === undefined ? undefined : PRICES[call.model];
    if (price === undefined) return undefined;
    total += callCostUsd(call.usage, price);
  }
  return total;
}

/** What the spending cap counts as already spent when a run resumes this journal. */
export function journalSpentUsd(journal: Journal): number | undefined {
  const cost = journalCostUsd(journal);
  return cost === undefined ? undefined : cost + (journal.unitemisedUsd ?? 0);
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

/** The jobs a journal has no final answer for. A call that failed is asked again; a Wording rejected twice is not. */
export function pendingJobs(jobs: Jobs, journal: Journal): Jobs {
  return {
    readings: jobs.readings.filter((job) => journal.readings[job.key]?.status !== 'ok'),
    wordings: jobs.wordings.filter((job) => {
      const status = journal.wordings[job.key]?.status;
      return status !== 'ok' && status !== 'rejected-twice';
    }),
  };
}

function failure(error: unknown): { error: string; model?: string; usage: Usage } {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof AnswerError) return { error: message, model: error.model, usage: error.usage };
  return { error: message, usage: { ...NO_USAGE } };
}

/**
 * The retry-once rule: a Wording the Wording check rejects is asked for once more, with the
 * check's finding in the request. Rejected again, the recording keeps that last attempt: on
 * replay the engine's own check rejects it again, so the step goes as a Proposal with the
 * standard Wording, as it would live.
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
  return { status: 'rejected-twice', attempts };
}

/** Thrown instead of sending once the run has stopped sending (a save failed, or a job threw). The call was not sent. */
export class SendingStopped extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SendingStopped';
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface RunInput {
  jobs: Jobs;
  journal: Journal;
  /**
   * The transport (behind the cap). Pass `concurrency` rather than a transport already wrapped
   * in withConcurrency: the run puts the limit outside its own stop, so that a call waiting
   * for a slot is not sent once the run has stopped sending.
   */
  transport: Transport;
  /** At most this many calls in flight. Default: no limit beyond the transport's own. */
  concurrency?: number;
  options: LiveOptions;
  /**
   * Called after every answer with the journal as it stands, so a crash loses at most the
   * calls in flight. If it throws, the run stops sending, lets the calls in flight finish
   * without saving again, and calls it once more at the end.
   */
  save: (journal: Journal) => void;
  /** Milliseconds since this session started. */
  elapsedMs: () => number;
  /** When this session started. Default: the journal's creation time. */
  startedAt?: string;
  log?: (line: string) => void;
  /** The cap the transport checks; the journal keeps what it counted with no usage figure. */
  cap?: SpendingCap;
}

export interface SaveFailure {
  /** The message of the last save that failed. */
  error: string;
  /** That error itself. */
  cause: unknown;
  /** Whether the save at the end succeeded, so the journal on disk has every answer after all. */
  savedAtEnd: boolean;
  /** Answers the journal on disk lacks: those since the last save that succeeded. */
  unsavedAnswers: number;
}

export interface RunResult {
  journal: Journal;
  /** A save failed during the run, and sending stopped there. */
  saveFailure?: SaveFailure;
  /** A job threw something unexpected, and sending stopped there. The first such error. */
  error?: unknown;
}

/**
 * Asks every pending job once, concurrently, and returns the updated journal. A call the
 * spending cap refuses was not sent: its job stays pending. Rejects only when a save failed
 * (with the save's error) or a job threw, and only after every call in flight has settled.
 */
export async function runJobs(input: RunInput): Promise<Journal> {
  const result = await runJobsSettled(input);
  if (result.error !== undefined) throw result.error;
  if (result.saveFailure !== undefined) throw result.saveFailure.cause;
  return result.journal;
}

/**
 * runJobs that never loses the journal: when a save fails or a job throws, it stops sending
 * (a call not yet sent stays pending, like one the cap refuses), lets the calls in flight
 * settle so their answers land in the journal, and returns the journal with what went wrong.
 * After a failed save it saves no more until the end, where it tries once more.
 */
export async function runJobsSettled(input: RunInput): Promise<RunResult> {
  const journal: Journal = structuredClone(input.journal);
  const session = { startedAt: input.startedAt ?? journal.createdAt, durationMs: 0 };
  journal.sessions.push(session);
  const unitemisedBefore = journal.unitemisedUsd ?? 0;

  let stoppedBecause: string | undefined;
  const gated: Transport = {
    name: input.transport.name,
    async send(call) {
      if (stoppedBecause !== undefined) throw new SendingStopped(`Not sent: ${stoppedBecause}`);
      return input.transport.send(call);
    },
  };
  // The limit is outside the stop: a call that waited for a slot checks it when its turn comes.
  const transport = input.concurrency === undefined ? gated : withConcurrency(gated, input.concurrency);

  let saveError: unknown;
  let saveErrorSeen = false;
  let unsavedAnswers = 0;
  let unexpected: { error: unknown } | undefined;
  const update = () => {
    session.durationMs = input.elapsedMs();
    if (input.cap !== undefined) journal.unitemisedUsd = unitemisedBefore + input.cap.state().unitemisedUsd;
  };
  const trySave = () => {
    try {
      input.save(journal);
      unsavedAnswers = 0;
      return true;
    } catch (error) {
      saveError = error;
      saveErrorSeen = true;
      return false;
    }
  };
  const saved = () => {
    update();
    unsavedAnswers++;
    if (saveErrorSeen) return;
    if (!trySave()) stoppedBecause ??= `the journal could not be saved (${messageOf(saveError)})`;
  };
  /** An answer asked again replaces the old one; the calls it was billed for stay in the journal. */
  const supersede = (calls: readonly { model?: string; usage: Usage }[]) => {
    const billed = calls.filter((call) => !isEmpty(call.usage)).map((call) => ({ ...(call.model === undefined ? {} : { model: call.model }), usage: call.usage }));
    if (billed.length > 0) journal.superseded = [...(journal.superseded ?? []), ...billed];
  };
  const pending = pendingJobs(input.jobs, journal);

  const notSent = (error: unknown) => error instanceof SpendingCapReached || error instanceof SendingStopped;

  const readings = pending.readings.map(async (job) => {
    let entry: ReadingEntry;
    try {
      const answer = await askReading(transport, input.options, job.input);
      entry = { status: 'ok', reading: answer.value, model: answer.model, usage: answer.usage };
    } catch (error) {
      if (notSent(error)) return;
      entry = { status: 'failed', ...failure(error) };
      input.log?.(`${job.ref}: ${failure(error).error}`);
    }
    const old = journal.readings[job.key];
    if (old !== undefined) supersede([old]);
    journal.readings[job.key] = entry;
    saved();
  });
  const wordings = pending.wordings.map(async (job) => {
    let refused = false;
    const entry = await wordWithGuard(job.request, async (rejected) => {
      try {
        return await askWording(transport, input.options, job.request, rejected);
      } catch (error) {
        if (notSent(error)) refused = true;
        throw error;
      }
    });
    // Refused before its first attempt: nothing was sent. Refused before its second: the first was billed and is kept.
    if (refused && entry.attempts.length === 1) return;
    const old = journal.wordings[job.key];
    if (old !== undefined) supersede(old.attempts);
    journal.wordings[job.key] = entry;
    if (entry.status !== 'ok') input.log?.(`${job.ref}: ${entry.status}`);
    saved();
  });
  // A job that throws stops the sending; the others still settle, so no answer in flight is lost.
  await Promise.all(
    [...readings, ...wordings].map((job) =>
      job.catch((error: unknown) => {
        unexpected ??= { error };
        stoppedBecause ??= `the run failed (${messageOf(error)})`;
      }),
    ),
  );
  update();

  const result: RunResult = { journal };
  if (unexpected !== undefined) result.error = unexpected.error;
  if (saveErrorSeen) {
    const savedAtEnd = trySave();
    result.saveFailure = { error: messageOf(saveError), cause: saveError, savedAtEnd, unsavedAnswers };
  }
  return result;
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
  for (const call of billedCalls(journal)) add(call.model, call.usage);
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
 * A Wording rejected twice is kept with its last attempt, so that replay rejects it again as
 * live would; only a Wording whose call gave no usable answer, or that has no answer yet, is
 * left out, and replays as a Model failure.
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
      if (entry === undefined || entry.status === 'failed' || last?.wording === undefined) return [];
      return [{ key: job.key, entry: { request: job.request, wording: last.wording, ...(last.model === undefined ? {} : { model: last.model }) } }];
    })
    .sort((a, b) => byText(a.key, b.key))
    .map(({ entry }) => entry);
  const cost = journalCostUsd(journal);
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
        // The Cast jobs are unique by key, so every one not in the recording was left out.
        wordingsLeftOut: cast.wordings.length - wordings.length,
        wordingsRejectedTwice: cast.wordings.filter((job) => journal.wordings[job.key]?.status === 'rejected-twice').length,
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
  wordings: { requests: number; firstTime: number; afterRetry: number; rejectedTwice: number; failed: number; pending: number; rejections: Rejection[] };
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

  const wordings = { requests: jobs.wordings.length, firstTime: 0, afterRetry: 0, rejectedTwice: 0, failed: 0, pending: 0, rejections: [] as Rejection[] };
  for (const job of jobs.wordings) {
    const entry = journal.wordings[job.key];
    if (entry === undefined) {
      wordings.pending++;
      continue;
    }
    if (entry.status === 'ok') {
      if (entry.attempts.length === 1) wordings.firstTime++;
      else wordings.afterRetry++;
    } else if (entry.status === 'rejected-twice') wordings.rejectedTwice++;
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
    costUsd: journalCostUsd(journal) ?? null,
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
    `- Rejected on both attempts: ${wordings.rejectedTwice} (kept in the recording; on replay the Wording check rejects them again, so the step goes as a Proposal with the standard Wording)`,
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

/** Every finding the Wording check can report, so the bound can take the longest second-attempt prompt. */
const PROBLEM_CODES = Object.keys({
  digit: 0,
  percent: 0,
  currency: 0,
  discount: 0,
  'number-word': 0,
  'date-word': 0,
  'earlier-message': 0,
  collection: 0,
  'unknown-slot': 0,
  'slot-not-allowed': 0,
  'unmatched-brace': 0,
  'missing-slot': 0,
  empty: 0,
} satisfies Record<WordingProblemCode, 0>) as WordingProblemCode[];

/** The guard's finding a second-attempt prompt quotes, at its assumed longest. */
const FOUND_BOUND_BYTES = 800;

export interface WorstCase {
  /** The sum of every call's spending-cap reservation; null when a model has no price. */
  usd: number | null;
  calls: number;
  /** The largest single reservation. */
  largestUsd: number;
}

/**
 * The most the run can cost: every call at the reservation the spending cap makes for it
 * (budget.ts: max_tokens of output and the input's byte bound at the dearest input-side
 * price), with a second attempt for every Wording.
 */
export function worstCaseBound(jobs: Jobs, options: LiveOptions): WorstCase {
  const calls: TransportCall[] = [
    ...jobs.readings.map((job) => readingCall(options, job.input)),
    ...jobs.wordings.map((job) => wordingCall(options, job.request)),
  ];
  const seconds = jobs.wordings.map((job) => PROBLEM_CODES.map((code) => wordingCall(options, job.request, { code, found: 'x'.repeat(FOUND_BOUND_BYTES) })));
  let usd: number | null = 0;
  let largestUsd = 0;
  const add = (amount: number | undefined) => {
    if (amount === undefined) usd = null;
    else {
      largestUsd = Math.max(largestUsd, amount);
      if (usd !== null) usd += amount;
    }
  };
  for (const call of calls) add(reservationUsd(call));
  for (const variants of seconds) {
    const amounts = variants.map((call) => reservationUsd(call));
    add(amounts.some((amount) => amount === undefined) ? undefined : Math.max(...(amounts as number[])));
  }
  return { usd, calls: calls.length + seconds.length, largestUsd };
}

const dollars = (amount: number) => `$${amount.toFixed(4)}`;
/** A cap as the Owner gave it: cents, or more digits when the cap has them. */
const capText = (amount: number) => (Number(amount.toFixed(2)) === amount ? `$${amount.toFixed(2)}` : `$${amount}`);
/** An upper bound rounded up to the cent, so the figure printed is never below the bound. */
const centsUp = (amount: number) => `$${(Math.ceil(amount * 100 - 1e-9) / 100).toFixed(2)}`;

export interface VerdictInput {
  capUsd: number;
  /** What the journal has spent already. */
  spentUsd: number;
  estimateUsd: number;
  boundUsd: number;
  largestUsd: number;
  concurrency: number;
}

/**
 * Whether the cap stops the run before the end. A call is sent only if spent plus in flight
 * plus its own reservation fits, so the run is sure to finish when its cost plus a full set of
 * calls in flight at their largest reservation fits under the cap.
 */
export function capVerdict(input: VerdictInput): string {
  const cap = capText(input.capUsd);
  if (input.spentUsd + input.estimateUsd > input.capUsd) {
    return `Cap verdict: a live run would refuse to start: the estimate (${dollars(input.estimateUsd)}) plus what the journal has spent (${dollars(input.spentUsd)}) is above the cap (${cap}).`;
  }
  if (input.spentUsd + input.boundUsd <= input.capUsd) {
    return `Cap verdict: the cap cannot stop this run before the end: even the worst case (${centsUp(input.spentUsd + input.boundUsd)}) fits under ${cap}.`;
  }
  const needed = input.spentUsd + input.estimateUsd + input.concurrency * input.largestUsd;
  const inFlight = `${input.concurrency} call${input.concurrency === 1 ? '' : 's'} in flight`;
  if (needed <= input.capUsd) {
    return `Cap verdict: at the estimate the cap would not stop the run before the end (${dollars(needed)} with ${inFlight}, of ${cap}); in the worst case (${centsUp(input.spentUsd + input.boundUsd)}) it would.`;
  }
  return `Cap verdict: at the estimate the cap would stop the run before the end (${dollars(needed)} with ${inFlight}, of ${cap}).`;
}

export interface DryRunInput {
  jobs: Jobs;
  options: LiveOptions;
  concurrency: number;
  /** What the journal has spent already; undefined when a model in it has no price. */
  spentUsd: number | undefined;
  capUsd?: number;
}

/** What the dry run prints after the estimate: the worst-case bound, and with --max-usd the cap and its verdict. */
export function dryRunLines(input: DryRunInput): string[] {
  const bound = worstCaseBound(input.jobs, input.options);
  const lines = [
    bound.usd === null
      ? `Worst-case upper bound: unknown (no price for a chosen model in src/model/pricing.ts); a live run would refuse to send to it.`
      : `Worst-case upper bound (cannot be exceeded): ${centsUp(bound.usd)} for ${bound.calls} calls (every call at max_tokens ${input.options.maxTokens ?? 16000} of output, thinking included, and its whole input at the dearest input-side price; a second attempt for every Wording)`,
    `- The spending cap reserves this worst case for each call before it is sent, HTTP retries included; an error status is not billed, and a timed-out call counts at its whole reservation.`,
  ];
  if (input.capUsd === undefined) return lines;
  lines.push(`Spending cap (--max-usd): ${capText(input.capUsd)}`);
  const guess = estimate(input.jobs, input.options).costUsd;
  if (input.spentUsd !== undefined && input.spentUsd > 0) lines.push(`Already spent in the journal, counted toward the cap: ${dollars(input.spentUsd)}`);
  if (guess === null || bound.usd === null || input.spentUsd === undefined) {
    lines.push('Cap verdict: cannot be judged: a model has no price in src/model/pricing.ts, so a live run would refuse to start.');
  } else {
    lines.push(capVerdict({ capUsd: input.capUsd, spentUsd: input.spentUsd, estimateUsd: guess, boundUsd: bound.usd, largestUsd: bound.largestUsd, concurrency: input.concurrency }));
  }
  return lines;
}

// ---------------------------------------------------------------------------------------------
// A recording session: the cap before, during and after the calls

export interface SessionInput {
  args: RunArgs;
  /** The jobs this invocation may ask (after --limit). */
  jobs: Jobs;
  /** The journal resumed, or a new one. */
  journal: Journal;
  /**
   * Builds the transport behind the cap, only once the session will send. The session puts
   * the concurrency limit outside it, so a call reserves only when it is about to go out.
   */
  connect: (cap: SpendingCap) => Transport;
  save: (journal: Journal) => void;
  elapsedMs: () => number;
  startedAt?: string;
  log?: (line: string) => void;
  /** Progress lines. */
  print?: (line: string) => void;
}

/**
 * The exit codes of `npm run record`:
 * - 0: finished.
 * - 1: an error. From a session: a job threw something unexpected after sending began; the
 *   run stopped sending, and the RUN FAILED line says what it was. (scripts/record.ts also
 *   exits 1 on any other error, and when writing the files after the session fails.)
 * - 2: refused to start, nothing was sent.
 * - 3: stopped at the spending cap.
 * - 4: the journal could not be saved during the run; it stopped sending, and the JOURNAL
 *   SAVE FAILED line says whether the save at the end put every answer on disk after all.
 * When more than one applies, the first of 1, 4, 3 wins; the lines say everything that happened.
 */
export type SessionExitCode = 0 | 1 | 2 | 3 | 4;

export interface SessionOutcome {
  journal: Journal;
  exitCode: SessionExitCode;
  /** For the very end, after the journal and the report are written. ACTUAL COST first, once sending began. */
  lines: string[];
  /** False when the last save failed: the journal on disk lacks answers that `journal` has, so it must not be overwritten by a save that is said to have failed. */
  journalSaved: boolean;
  /** With exit code 1: the error, so the caller can show its stack. */
  error?: unknown;
}

/** The ACTUAL COST line: the journal's usage figures at the prices in pricing.ts. */
export function actualCostLine(journal: Journal, capUsd: number, before?: Journal): string {
  const cost = journalCostUsd(journal);
  const cap = capText(capUsd);
  if (cost === undefined) {
    return `ACTUAL COST: unknown of cap ${cap}: a response came from a model with no price in src/model/pricing.ts (${PRICES_SOURCE}); the cap counted it at its reservation`;
  }
  const unitemised = journal.unitemisedUsd ?? 0;
  const earlier = before === undefined ? undefined : journalSpentUsd(before);
  const total = cost + unitemised;
  return [
    `ACTUAL COST: ${dollars(total)} of cap ${cap}, from the API's usage figures priced with src/model/pricing.ts (${PRICES_SOURCE})`,
    ...(unitemised > 0 ? [`; ${dollars(unitemised)} of it counted at its reservation, for calls with no usage figure (a timeout) or a server-side fallback`] : []),
    ...(earlier !== undefined && earlier > 0 ? [`; ${dollars(earlier)} of it in earlier sessions of this journal`] : []),
  ].join('');
}

/** A live run: refuses to start without a cap or above it, sends behind the cap, and says what it cost. */
export async function recordSession(input: SessionInput): Promise<SessionOutcome> {
  const { args, journal } = input;
  const refuse = (reason: string): SessionOutcome => ({ journal, exitCode: 2, lines: [`Refused to start: ${reason} Nothing was sent.`], journalSaved: true });
  if (args.dryRun) throw new Error('recordSession is for a live run; a dry run sends nothing');
  const capUsd = args.maxUsd;
  if (capUsd === undefined) return refuse('--max-usd is required for a run that is not --dry-run.');
  const spent = journalSpentUsd(journal);
  if (spent === undefined) return refuse('the journal holds an answer from a model with no price in src/model/pricing.ts, so what it spent is unknown.');
  const options: LiveOptions = { readingModel: args.readingModel, wordingModel: args.wordingModel, effort: args.effort };
  const pending = pendingJobs(input.jobs, journal);
  const guess = estimate(pending, options).costUsd;
  if (guess === null) return refuse('a chosen model has no price in src/model/pricing.ts, so its cost cannot be bounded.');
  if (spent + guess > capUsd) {
    return refuse(`the estimate (${dollars(guess)}) plus what the journal has spent (${dollars(spent)}) is above the cap (${capText(capUsd)}).`);
  }

  const cap = spendingCap({ capUsd, alreadySpentUsd: spent });
  const transport = input.connect(cap);
  input.print?.(
    `Asking ${pending.readings.length} Readings and ${pending.wordings.length} Wordings through the ${args.transport} transport, under a cap of ${capText(capUsd)}${spent > 0 ? ` (${dollars(spent)} already spent)` : ''}.`,
  );
  const result = await runJobsSettled({
    jobs: input.jobs,
    journal,
    transport,
    concurrency: args.concurrency,
    options,
    save: input.save,
    elapsedMs: input.elapsedMs,
    ...(input.startedAt === undefined ? {} : { startedAt: input.startedAt }),
    ...(input.log === undefined ? {} : { log: input.log }),
    cap,
  });
  const done = result.journal;
  const lines = [actualCostLine(done, capUsd, journal)];
  const state = cap.state();
  const left = pendingJobs(input.jobs, done);
  const notAnswered = `${left.readings.length + left.wordings.length} requests were not answered`;
  if (state.stopped !== undefined) {
    lines.push(
      `STOPPED AT SPENDING CAP: spent ${dollars(state.spentUsd)} of cap ${capText(capUsd)}: ${state.stopped}. ${notAnswered}; the journal keeps every answer, so a run with a higher --max-usd resumes from here.`,
    );
  }
  const failure = result.saveFailure;
  if (failure !== undefined) {
    lines.push(
      failure.savedAtEnd
        ? `JOURNAL SAVE FAILED: ${failure.error}. The run stopped sending at the first failed save and let the calls in flight finish; the save at the end succeeded, so the journal on disk keeps every answer. ${notAnswered}; run the script again to resume.`
        : `JOURNAL SAVE FAILED: ${failure.error}. The run stopped sending at the first failed save and let the calls in flight finish; the save at the end failed too, so the journal on disk lacks the ${failure.unsavedAnswers} answers since its last successful save: a resumed run has them asked again, and pays for them again. ${notAnswered}.`,
    );
  }
  if (result.error !== undefined) {
    lines.push(`RUN FAILED: ${messageOf(result.error)}. The run stopped sending and let the calls in flight finish. ${notAnswered}.`);
  }
  const exitCode: SessionExitCode = result.error !== undefined ? 1 : failure !== undefined ? 4 : state.stopped !== undefined ? 3 : 0;
  return {
    journal: done,
    exitCode,
    lines,
    journalSaved: failure === undefined || failure.savedAtEnd,
    ...(result.error === undefined ? {} : { error: result.error }),
  };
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
  /** The most this run may spend, in US dollars, the journal's earlier spending included. Required unless dryRun. */
  maxUsd?: number;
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
      case '--max-usd': {
        const text = value(flag, index++);
        const amount = /^[0-9]+(\.[0-9]+)?$/.test(text) ? Number(text) : Number.NaN;
        if (!Number.isFinite(amount) || amount <= 0) throw new Error(`--max-usd needs an amount of US dollars above 0, such as 0.50, got "${text}"`);
        args.maxUsd = amount;
        break;
      }
      default:
        throw new Error(
          `Unknown flag ${flag}. Flags: --transport api|cli, --language hu|en, --model, --reading-model, --wording-model, --effort, --limit n, --concurrency n, --max-usd amount, --dry-run, --fresh`,
        );
    }
  }
  if (!args.dryRun && args.maxUsd === undefined) {
    throw new Error('--max-usd is required for every run that is not --dry-run: give the most this run may spend in US dollars, such as --max-usd 0.50. Nothing was sent.');
  }
  return args;
}
