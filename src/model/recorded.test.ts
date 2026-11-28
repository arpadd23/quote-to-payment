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
  const byCode = (list: typeof failures) => list.reduce<Record<string, number>>((counts, f) => ({ ...counts, [f.problem.code]: (counts[f.problem.code] ?? 0) + 1 }), {});

  it('holds all 155 Wordings the demo can ask for, made under the current Prompt version', () => {
    expect(committed.meta.promptVersion).toBe(PROMPT_VERSION);
    expect(committed.wordings).toHaveLength(155);
  });

  /**
   * The Wordings this Recording holds that claim an earlier message, with the word the claim
   * rules found. They were recorded before the rule existed; on replay each becomes a
   * wording-rejected Proposal with the standard Wording, until the new Recording (ticket 12).
   */
  const CLAIM_AN_EARLIER_MESSAGE: [request: string, found: string][] = [
    ['nudge 2, Bogáncs Fodrászat Bt.: egy második split klíma telepítése a szalon vendégterébe', 'ismét'],
    ['nudge 3, Bogáncs Fodrászat Bt.: egy második split klíma telepítése a szalon vendégterébe', 'ismét'],
    ['reminder 2, Bogáncs Fodrászat Bt.: egy második split klíma telepítése a szalon vendégterébe', 'újra'],
    ['nudge 2, Ezüstfenyő Ügyvédi Iroda: a három irodahelyiség klímáinak éves karbantartása', 'Ismételten'],
    ['reminder 2, Ezüstfenyő Ügyvédi Iroda: a három irodahelyiség klímáinak éves karbantartása', 'ismét'],
    ['nudge 3, Hársmező Panzió Kft.: egy multi split rendszer telepítése egy kültéri és négy beltéri egységgel a vendégszobákba', 'ismét'],
    ['reminder 2, Hársmező Panzió Kft.: egy multi split rendszer telepítése egy kültéri és négy beltéri egységgel a vendégszobákba', 'ismét'],
    ['reminder 2, Kakukkfű Bisztró Kft.: a vendégtér két régi klímájának cseréje két új, csendesebb egységre', 'Ismételten'],
    ['reminder 2, Mosolyív Fogászat Kft.: a két kezelőhelyiség klímájának éves karbantartása és fertőtlenítő tisztítása', 'ismét'],
    ['reminder 2, Mosolyív Fogászat Kft.: a váróterem és a recepció klímájának cseréje egy csendesebb, nagyobb teljesítményű egységre', 'ismét'],
    ['reminder 2, Rézkapu Könyvelőiroda Bt.: az iroda három klímájának tisztítása és fertőtlenítése', 'ismételt'],
    ['reminder 2, Rézkapu Könyvelőiroda Bt.: egy folyamatos üzemre tervezett klíma telepítése a szerverszobába', 'ismételten'],
    ['reminder 2, Rézkapu Könyvelőiroda Bt.: egy tartalék klíma telepítése a szerverszobába', 'ismét'],
    ['nudge 3, Tavirózsa Rendezvényház Kft.: a büfé klímájának cseréje egy nagyobb teljesítményű egységre', 'ismét'],
    ['reminder 2, Tavirózsa Rendezvényház Kft.: a büfé klímájának cseréje egy nagyobb teljesítményű egységre', 'ismét'],
    ['reminder 2, Tölgyliget Társasházkezelő Kft.: a földszinti közös helyiség klímájának tisztítása', 'Ismételt'],
    ['reminder 2, Tölgyliget Társasházkezelő Kft.: a mélygarázsban lévő kapcsolóhelyiség klímájának javítása', 'ismételten'],
    ['nudge 3, Tölgyliget Társasházkezelő Kft.: a társasház közös irodájához tartozó, meghibásodott kültéri egység cseréje', 'ismét'],
    ['nudge 3, Bagaméri Zsolt: egy split klíma telepítése a garázs feletti műhelybe', 'ismét'],
    ['reminder 2, Bagaméri Zsolt: két split klíma telepítése a nappaliba és a hálóba', 'ismételten'],
    ['reminder 2, Fehérvári Noémi: egy fali split klíma telepítése a dolgozószobába a mobilklíma helyett', 'Ismételten'],
    ['nudge 3, Fehérvári Noémi: egy split klíma telepítése a hálószobába, a dolgozószobaival azonos típusból', 'ismét'],
    ['reminder 2, Pálfi Gedeon: levegő-víz hőszivattyú telepítése a családi ház fűtésére és hűtésére', 'ismételten'],
    ['reminder 2, Sárközi Levente: egy split klíma telepítése a gyerekszobába', 'ismét'],
    ['nudge 3, Ördögh Tamás: a nappaliban lévő, más által szerelt klíma tisztítása és átvizsgálása', 'ismét'],
    ['reminder 2, Ördögh Tamás: egy split klíma telepítése a hálószobába', 'ismét'],
  ];

  it('rejects exactly the 26 Wordings that claim an earlier message, until the new Recording: none leaves out a required slot or mentions debt collection', () => {
    expect(byCode(failures)).toEqual({ 'earlier-message': 26 });
    expect(failures).toEqual(CLAIM_AN_EARLIER_MESSAGE.map(([request, found]) => ({ request, problem: { code: 'earlier-message', found } })));
  });
});
