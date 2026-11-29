import { describe, expect, it } from 'vitest';
import { checkWording } from '../core/index';
import type { WordingRequest } from '../core/index';
import { COMMITTED_RECORDINGS } from './index';
import { PROMPT_VERSION } from './prompts';
import { canonicalJson, emptyRecording, parseRecording, readingKey, recordedModel, wordingKey } from './recorded';
import type { Recording } from './recorded';

const NL = String.fromCharCode(10);

const request: WordingRequest = {
  purpose: 'reminder',
  step: 2,
  customer: { name: 'Sárközi Levente', kind: 'person' },
  jobTitle: 'egy split klíma telepítése a gyerekszobába',
  language: 'hu',
};
const replyInput = { replyText: `Mehet.${NL}Zsolt`, quoteTitle: 'egy split klíma telepítése', language: 'hu' as const };

function recording(overrides: Partial<Recording['meta']> = {}): Recording {
  const base = emptyRecording('hu');
  return {
    ...base,
    meta: { ...base.meta, source: 'recorded', transport: 'fake', recordedOn: '2026-12-01', ...overrides },
    readings: [{ request: replyInput, reading: { kind: 'accept', asks: 'Az ügyfél megrendeli a munkát.' }, model: 'claude-opus-5-5' }],
    wordings: [{ request, wording: { subject: 'Lejárt számla', body: 'Tisztelt Sárközi Levente!' }, model: 'claude-opus-5-5' }],
  };
}

describe('recordedModel', () => {
  it('answers a recorded Reading and a recorded Wording', async () => {
    const model = recordedModel(recording());
    await expect(model.read(replyInput)).resolves.toEqual({ kind: 'accept', asks: 'Az ügyfél megrendeli a munkát.' });
    await expect(model.word(request)).resolves.toEqual({ subject: 'Lejárt számla', body: 'Tisztelt Sárközi Levente!' });
  });

  it('throws on a request it has no answer for, so the engine falls back', async () => {
    const model = recordedModel(recording());
    await expect(model.read({ ...replyInput, replyText: 'Nem kérem.' })).rejects.toThrow(/no recorded Reading/);
    await expect(model.word({ ...request, step: 1 })).rejects.toThrow(/no recorded Wording/);
    await expect(model.word({ ...request, language: 'en' })).rejects.toThrow(/no recorded Wording/);
  });

  it('finds the answer whatever order the request object lists its keys in', async () => {
    const model = recordedModel(recording());
    const shuffled = {
      language: 'hu' as const,
      jobTitle: request.jobTitle,
      customer: { kind: 'person' as const, name: 'Sárközi Levente' },
      step: 2,
      purpose: 'reminder' as const,
    };
    await expect(model.word(shuffled)).resolves.toMatchObject({ subject: 'Lejárt számla' });
    expect(wordingKey(shuffled)).toBe(wordingKey(request));
    expect(readingKey({ language: 'hu', quoteTitle: replyInput.quoteTitle, replyText: replyInput.replyText })).toBe(readingKey(replyInput));
  });

  it('refuses a recording made with other prompts unless told to accept it', async () => {
    const stale = recording({ promptVersion: '00000000000000' });
    expect(() => recordedModel(stale)).toThrow(/prompt version 00000000000000/);
    const model = recordedModel(stale, { acceptOtherPromptVersion: true });
    await expect(model.read(replyInput)).resolves.toMatchObject({ kind: 'accept' });
  });

  it('hands out copies, so a caller cannot change the recording', async () => {
    const model = recordedModel(recording());
    const first = await model.word(request);
    first.subject = 'changed';
    await expect(model.word(request)).resolves.toMatchObject({ subject: 'Lejárt számla' });
  });

  it('refuses a recording with two different answers for one request', () => {
    const twice = recording();
    twice.readings.push({ request: replyInput, reading: { kind: 'decline', asks: '' } });
    expect(() => recordedModel(twice)).toThrow(/twice/);
  });
});

describe('the recording format', () => {
  it('keys a request by a readable canonical serialisation, not a hash', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { f: 1, e: 0 }], c: 'x' } })).toBe('{"a":{"c":"x","d":[2,{"e":0,"f":1}]},"b":1}');
    expect(readingKey(replyInput)).toBe(canonicalJson({ language: 'hu', quoteTitle: replyInput.quoteTitle, replyText: replyInput.replyText }));
    expect(wordingKey(request)).toContain('Sárközi Levente');
  });

  it('leaves out of the key anything that is not part of the request', () => {
    const withExtra = { ...request, customer: { ...request.customer, email: 'x@example.test' } } as WordingRequest;
    expect(wordingKey(withExtra)).toBe(wordingKey(request));
  });

  it('starts empty, with source none and the current prompt version', () => {
    const empty = emptyRecording('hu');
    expect(empty.meta.source).toBe('none');
    expect(empty.meta.promptVersion).toBe(PROMPT_VERSION);
    expect(empty.readings).toEqual([]);
    expect(empty.wordings).toEqual([]);
  });

  it('parses its own JSON and rejects anything else', () => {
    const made = recording();
    expect(parseRecording(JSON.parse(JSON.stringify(made)))).toEqual(made);
    expect(() => parseRecording({ format: 1 })).toThrow(/recording/);
    expect(() => parseRecording({ ...made, readings: [{ request: replyInput, reading: { kind: 'yes', asks: '' } }] })).toThrow(/recording/);
    expect(() => parseRecording({ ...made, format: 2 })).toThrow(/recording/);
  });

  it('parses a recording made before the Wordings rejected twice were counted, and refuses a count that is not one', () => {
    const made = recording();
    const { wordingsRejectedTwice: _counted, ...uncounted } = made.meta.counts;
    const older: Recording = { ...made, meta: { ...made.meta, counts: uncounted } };
    expect(parseRecording(JSON.parse(JSON.stringify(older)))).toEqual(older);
    for (const wrong of [-1, '1', null]) {
      expect(() => parseRecording({ ...made, meta: { ...made.meta, counts: { ...made.meta.counts, wordingsRejectedTwice: wrong } } }), String(wrong)).toThrow(/recording/);
    }
  });
});

describe('the committed Recording, run through the Wording check', () => {
  const committed = parseRecording(COMMITTED_RECORDINGS['./recorded/hu.json']);
  /** Every recorded Wording the check rejects today, named by its request, with what the check found. */
  const failures = committed.wordings.flatMap((entry) => {
    const check = checkWording(entry.wording, entry.request);
    const { purpose, step, customer, jobTitle } = entry.request;
    return check.ok ? [] : [{ request: `${purpose} ${step}, ${customer.name}: ${jobTitle}`, problem: check.problem }];
  });

  it('holds all 155 Wordings the demo can ask for, made under the current Prompt version', () => {
    expect(committed.meta.promptVersion).toBe(PROMPT_VERSION);
    expect(committed.wordings).toHaveLength(155);
  });

  it('rejects exactly one of its 155 Wordings, the one the run kept after the check refused it twice: the third Nudge to Q-31, which claims an earlier message', () => {
    // The run keeps such a Wording on purpose, so a replay refuses it again as the live run did
    // and sends the standard Wording as a Proposal instead. Every other Wording passes the check.
    expect(failures).toEqual([
      {
        request: 'nudge 3, Fehérvári Noémi: egy split klíma telepítése a hálószobába, a dolgozószobaival azonos típusból',
        problem: { code: 'earlier-message', found: 'ismét' },
      },
    ]);
    expect(committed.meta.counts.wordingsRejectedTwice).toBe(1);
  });
});
