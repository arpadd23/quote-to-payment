// The recording format, and a Model that answers from a recording (ADR 0002). A recording
// is committed to the repo, so it is written for review: every answer sits next to the
// request it answers, spelled out, and the lookup key is a canonical serialisation of that
// request rather than a hash. A diff of the file shows exactly which answer changed.

import { REPLY_KINDS, PROMPT_VERSION } from './prompts';
import type { Price } from './pricing';
import { NO_USAGE } from './types';
import type { Language, Model, Reading, ReadingInputLike, Usage, Wording, WordingRequest } from './types';

export interface RecordingMeta {
  /** 'none' marks the placeholder committed before any real run. */
  source: 'recorded' | 'none';
  language: Language;
  /** promptVersion() of the prompts the answers were asked with. */
  promptVersion: string;
  /** The models the run asked. */
  models: { reading: string; wording: string };
  /** The models that actually answered; a server-side fallback can add one. */
  answeredBy: string[];
  /** YYYY-MM-DD of the run, empty for 'none'. */
  recordedOn: string;
  transport: 'api' | 'cli' | 'fake' | 'none';
  /** The whole run: the Cast requests and the evaluation set. */
  tokens: Usage;
  /** Dollars at `prices`, or null when a model that answered has no known price. */
  costUsd: number | null;
  prices: Record<string, Price>;
  pricesSource: string;
  /** Wall-clock time of the run, summed over resumed sessions. */
  durationMs: number;
  counts: {
    readings: number;
    wordings: number;
    /** Cast Wordings left out of the recording: their call gave no usable answer, or they were not answered yet. Replayed, the engine records a Model failure. */
    wordingsLeftOut: number;
    /**
     * Cast Wordings in the recording that the Wording check rejected on both attempts; each
     * holds its last attempt. Absent in a recording made before this was counted.
     */
    wordingsRejectedTwice?: number;
  };
}

export interface RecordedReading {
  request: ReadingInputLike;
  reading: Reading;
  model?: string;
}

export interface RecordedWording {
  request: WordingRequest;
  wording: Wording;
  model?: string;
}

export interface Recording {
  format: 1;
  meta: RecordingMeta;
  readings: RecordedReading[];
  wordings: RecordedWording[];
}

/** JSON with every object's keys sorted, so equal values serialise equally whatever their key order. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value !== 'object' || value === null) return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, sortKeys(record[key])]),
  );
}

/** Only the fields that are the request: an extra field the caller happens to carry must not change the key. */
export function readingRequestOf(input: ReadingInputLike): ReadingInputLike {
  return { language: input.language, quoteTitle: input.quoteTitle, replyText: input.replyText };
}

export function wordingRequestOf(request: WordingRequest): WordingRequest {
  return {
    customer: { kind: request.customer.kind, name: request.customer.name },
    jobTitle: request.jobTitle,
    language: request.language,
    purpose: request.purpose,
    step: request.step,
  };
}

export function readingKey(input: ReadingInputLike): string {
  return canonicalJson(readingRequestOf(input));
}

export function wordingKey(request: WordingRequest): string {
  return canonicalJson(wordingRequestOf(request));
}

export function emptyRecording(language: Language): Recording {
  return {
    format: 1,
    meta: {
      source: 'none',
      language,
      promptVersion: PROMPT_VERSION,
      models: { reading: '', wording: '' },
      answeredBy: [],
      recordedOn: '',
      transport: 'none',
      tokens: { ...NO_USAGE },
      costUsd: null,
      prices: {},
      pricesSource: '',
      durationMs: 0,
      counts: { readings: 0, wordings: 0, wordingsLeftOut: 0, wordingsRejectedTwice: 0 },
    },
    readings: [],
    wordings: [],
  };
}

export interface RecordedModelOptions {
  /** Answer from a recording made with other prompts. For inspecting an old recording, never for the page. */
  acceptOtherPromptVersion?: boolean;
}

export function recordedModel(recording: Recording, options: RecordedModelOptions = {}): Model {
  const version = recording.meta.promptVersion;
  if (version !== PROMPT_VERSION && options.acceptOtherPromptVersion !== true) {
    throw new Error(
      `This recording was made with prompt version ${version}, and the prompts are now ${PROMPT_VERSION}: record again (npm run record) or accept the old version explicitly.`,
    );
  }
  const readings = indexBy(recording.readings, (entry) => readingKey(entry.request), (entry) => entry.reading);
  const wordings = indexBy(recording.wordings, (entry) => wordingKey(entry.request), (entry) => entry.wording);
  return {
    async read(input) {
      const reading = readings.get(readingKey(input));
      if (reading === undefined) throw new Error('There is no recorded Reading for this Reply');
      return { ...reading };
    },
    async word(request) {
      const wording = wordings.get(wordingKey(request));
      if (wording === undefined) throw new Error(`There is no recorded Wording for ${request.purpose} step ${request.step}`);
      return { ...wording };
    },
  };
}

function indexBy<E, A>(entries: readonly E[], keyOf: (entry: E) => string, answerOf: (entry: E) => A): Map<string, A> {
  const index = new Map<string, A>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const answer = answerOf(entry);
    const known = index.get(key);
    if (known !== undefined && canonicalJson(known) !== canonicalJson(answer)) {
      throw new Error(`The recording answers one request twice, differently: ${key.slice(0, 120)}`);
    }
    index.set(key, answer);
  }
  return index;
}

// ---------------------------------------------------------------------------------------------
// Reading a recording from JSON

const isText = (value: unknown): value is string => typeof value === 'string';
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isLanguage = (value: unknown): value is Language => value === 'hu' || value === 'en';
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function isUsage(value: unknown): value is Usage {
  return (
    isObject(value) &&
    isCount(value['inputTokens']) &&
    isCount(value['outputTokens']) &&
    isCount(value['cacheCreationInputTokens']) &&
    isCount(value['cacheReadInputTokens'])
  );
}

function isReadingInput(value: unknown): value is ReadingInputLike {
  return isObject(value) && isText(value['replyText']) && isText(value['quoteTitle']) && isLanguage(value['language']);
}

function isWordingRequest(value: unknown): value is WordingRequest {
  if (!isObject(value) || !isObject(value['customer'])) return false;
  const customer = value['customer'];
  return (
    (value['purpose'] === 'nudge' || value['purpose'] === 'reminder') &&
    typeof value['step'] === 'number' &&
    isText(customer['name']) &&
    (customer['kind'] === 'person' || customer['kind'] === 'company') &&
    isText(value['jobTitle']) &&
    isLanguage(value['language'])
  );
}

function isMeta(value: unknown): value is RecordingMeta {
  if (!isObject(value)) return false;
  const models = value['models'];
  const counts = value['counts'];
  return (
    (value['source'] === 'recorded' || value['source'] === 'none') &&
    isLanguage(value['language']) &&
    isText(value['promptVersion']) &&
    isObject(models) &&
    isText(models['reading']) &&
    isText(models['wording']) &&
    Array.isArray(value['answeredBy']) &&
    value['answeredBy'].every(isText) &&
    isText(value['recordedOn']) &&
    ['api', 'cli', 'fake', 'none'].includes(String(value['transport'])) &&
    isUsage(value['tokens']) &&
    (value['costUsd'] === null || isCount(value['costUsd'])) &&
    isObject(value['prices']) &&
    isText(value['pricesSource']) &&
    isCount(value['durationMs']) &&
    isObject(counts) &&
    isCount(counts['readings']) &&
    isCount(counts['wordings']) &&
    isCount(counts['wordingsLeftOut']) &&
    // Optional: a recording made before it was counted has none.
    (counts['wordingsRejectedTwice'] === undefined || isCount(counts['wordingsRejectedTwice']))
  );
}

/** Checks a value read from a recording file. Throws on anything that is not a recording. */
export function parseRecording(value: unknown): Recording {
  const fail = (why: string): never => {
    throw new Error(`Not a recording: ${why}`);
  };
  if (!isObject(value)) return fail('not an object');
  if (value['format'] !== 1) return fail('unknown format');
  if (!isMeta(value['meta'])) return fail('meta is incomplete');
  const readings = value['readings'];
  const wordings = value['wordings'];
  if (!Array.isArray(readings) || !Array.isArray(wordings)) return fail('readings and wordings must be lists');
  for (const entry of readings) {
    if (!isObject(entry) || !isReadingInput(entry['request'])) return fail('a Reading has no request');
    const reading = entry['reading'];
    if (!isObject(reading) || !(REPLY_KINDS as readonly unknown[]).includes(reading['kind']) || !isText(reading['asks'])) {
      return fail('a Reading is malformed');
    }
  }
  for (const entry of wordings) {
    if (!isObject(entry) || !isWordingRequest(entry['request'])) return fail('a Wording has no request');
    const wording = entry['wording'];
    if (!isObject(wording) || !isText(wording['subject']) || !isText(wording['body'])) return fail('a Wording is malformed');
  }
  return value as unknown as Recording;
}
