// The Number guard inside the engine: never-event 4 end to end, the standard Wordings for
// any customer name and job title, an Approver's edit through checkEdit and decide, and
// generated Wordings from a seeded generator.

import { describe, expect, it } from 'vitest';
import { checkWording } from './index';
import type { Category, Customer, Decision, Engine, Language, Proposal, Wording, WordingProblemCode, WordingRequest } from './index';
import {
  acceptingModel,
  advanceTo,
  allNudgesAlone,
  customer,
  failingModel,
  invoiceFor,
  quote,
  recordingInvoicing,
  REQUIRED_DETAILS,
  setup,
  wordingModel,
} from './test-fakes';

const LF = String.fromCharCode(10);
const allRemindersAlone: readonly Category[] = ['reminder-1', 'reminder-2'];
type SendProposal = Extract<Proposal, { kind: 'send' }>;

function sendProposals(engine: Engine): SendProposal[] {
  return engine.view().proposals.flatMap((p) => (p.kind === 'send' ? [p] : []));
}

/** One violation of each kind, as a Model might slip it into an otherwise friendly sentence. */
const VIOLATIONS: [code: WordingProblemCode, sentence: string, found: string][] = [
  ['digit', 'Ha most dönt, 5 napig tartjuk.', '5'],
  ['percent', 'Most százalékos engedményt is adunk.', 'százalékos'],
  ['currency', 'Az egész csak pár forint.', 'forint'],
  ['discount', 'Ha most dönt, ingyenes a kiszállás.', 'ingyenes'],
  ['number-word', 'Kérjük, három napon belül jelezzen.', 'három'],
  ['date-word', 'Péntekig tartjuk az árat.', 'Péntekig'],
];

describe('never-event 4: a Wording with a number of its own is never sent', () => {
  for (const [code, sentence, found] of VIOLATIONS) {
    it(`Nudge, ${code}: recorded as wording-rejected, the standard text is proposed though nudge-1 goes alone, and Mail never sees the text`, async () => {
      const model = wordingModel(() => ({ subject: 'Ajánlatunk', body: `Kedves Péter! ${sentence} Bruttó: {grossAmount}.` }));
      const { engine, mail } = setup({ model, alone: allNudgesAlone });
      await engine.sendQuote(quote('Q-1'));
      await advanceTo(engine, 2);

      expect(mail.sent).toEqual([]);
      expect(engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
        expect.objectContaining({ purpose: 'nudge', about: 'Q-1', step: 1, problem: { code, found }, wording: expect.objectContaining({ body: expect.stringContaining(sentence) }) }),
      ]);
      const [proposal] = sendProposals(engine);
      expect(proposal).toMatchObject({ status: 'waiting', reason: 'wording-rejected', wording: { subject: 'Megérkezett az ajánlatunk? – Split klíma telepítése' } });
      expect(proposal?.message.body).not.toContain(sentence);

      await engine.decide(proposal!.id, { kind: 'send', verdict: 'approve' });
      expect(mail.sent).toHaveLength(1);
      expect(mail.sent.every((m) => !m.body.includes(found) && !m.subject.includes(found))).toBe(true);
    });

    it(`Reminder, ${code}: recorded as wording-rejected, the standard text is proposed though reminder-1 goes alone, and Mail never sees the text`, async () => {
      const model = acceptingModel(() => ({ subject: 'Számla {invoiceNumber}', body: `${sentence} Még fizetendő: {outstandingAmount}.` }));
      const s = setup({ model, invoicing: recordingInvoicing(), alone: allRemindersAlone });
      const invoiceId = await invoiceFor(s.engine, 'Q-1');
      await advanceTo(s.engine, 11);

      expect(s.mail.sent).toEqual([]);
      expect(s.engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
        expect.objectContaining({ purpose: 'reminder', about: invoiceId, step: 1, problem: { code, found } }),
      ]);
      const [proposal] = sendProposals(s.engine);
      expect(proposal).toMatchObject({ status: 'waiting', reason: 'wording-rejected', wording: { subject: 'Fizetési emlékeztető: {invoiceNumber} – Split klíma telepítése' } });

      await s.engine.decide(proposal!.id, { kind: 'send', verdict: 'approve' });
      expect(s.mail.sent).toHaveLength(1);
      expect(s.mail.sent.every((m) => !m.body.includes(found) && !m.subject.includes(found))).toBe(true);
    });
  }

  it('a violation in the subject alone is caught the same way', async () => {
    const model = wordingModel(() => ({ subject: '20% kedvezmény csak most', body: 'Kedves Péter! Bruttó: {grossAmount}.' }));
    const { engine, mail } = setup({ model, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().find((e) => e.type === 'wording-rejected')).toMatchObject({ problem: { code: 'digit', found: '20' } });
  });
});

describe('the standard Wordings pass for any customer name and job title', () => {
  const names: Customer[] = [
    customer({ name: 'Klíma 2000 Kft.', kind: 'company' }),
    customer({ name: 'Öt Csillag Hűtés Bt.', kind: 'company' }),
    customer({ name: 'Hétfői Anna', kind: 'person' }),
    customer({ name: 'Euró-Klíma 100% Kft.', kind: 'company' }),
  ];
  const titles = ['két split klíma telepítése', '2 db split klíma telepítése', 'Ingyenes felmérés és 3 db beltéri egység', 'Hőszivattyú beépítése péntekig'];

  for (const language of ['hu', 'en'] as const) {
    it(`${language}: every Nudge and Reminder step, person and company, goes out on the standard text with no wording-rejected Entry`, async () => {
      for (const [index, who] of names.entries()) {
        const title = titles[index]!;
        const s = setup({ model: failingModel(), invoicing: recordingInvoicing(), language });
        await s.engine.sendQuote({ id: 'Q-1', customer: who, title, netAmount: 100000 });
        await s.engine.sendQuote({ id: 'Q-2', customer: who, title, netAmount: 50000 });
        await s.engine.receiveReply('Q-2', 'Elfogadjuk.');
        await s.engine.decide(s.engine.view().proposals.find((p) => p.kind === 'reply')!.id, { kind: 'reply', verdict: 'win' });
        await s.engine.completeJob('J-Q-2');
        await advanceTo(s.engine, 15);

        expect(s.engine.ledger().filter((e) => e.type === 'wording-rejected'), who.name).toEqual([]);
        const proposals = sendProposals(s.engine);
        expect(proposals.map((p) => `${p.purpose}-${p.step}`).sort(), who.name).toEqual(['nudge-1', 'nudge-2', 'nudge-3', 'reminder-1', 'reminder-2']);
        for (const proposal of proposals) {
          expect(proposal.reason).toBe('category-asks');
          const request: WordingRequest = { purpose: proposal.purpose, step: proposal.step, customer: { name: who.name, kind: who.kind }, jobTitle: title, language };
          expect(checkWording(proposal.wording, request), `${who.name} ${proposal.purpose}-${proposal.step}`).toEqual({ ok: true });
        }
      }
    });
  }
});

describe('checkEdit: the guard for an Approver edit, before it is submitted', () => {
  async function waitingNudge(title = 'két split klíma telepítése') {
    const s = setup();
    await s.engine.sendQuote(quote('Q-1', { title }));
    await advanceTo(s.engine, 2);
    return { ...s, id: sendProposals(s.engine)[0]!.id };
  }

  const edits: [label: string, edited: Wording, expected: ReturnType<typeof checkWording>][] = [
    ['a plain edit', { subject: 'Rövid kérdés', body: 'Kedves Péter! Megkapta az ajánlatot? Bruttó: {grossAmount}, kelte: {quoteDate}.' }, { ok: true }],
    ['words from the Quote title', { subject: 'A két split klíma', body: 'A két split klíma ajánlatáról írunk.' + REQUIRED_DETAILS.nudge }, { ok: true }],
    ['a digit', { subject: 'Rövid kérdés', body: 'Szerelés 3 napon belül.' }, { ok: false, problem: { code: 'digit', found: '3' } }],
    ['a discount', { subject: 'Ajánlat', body: 'Most kedvezménnyel!' }, { ok: false, problem: { code: 'discount', found: 'kedvezménnyel' } }],
    ['a Reminder slot', { subject: 'Ajánlat', body: 'Határidő: {dueDate}' }, { ok: false, problem: { code: 'slot-not-allowed', found: '{dueDate}' } }],
  ];

  it.each(edits)('agrees with what decide then does, and records nothing: %s', async (_label, edited, expected) => {
    const { engine, mail, id } = await waitingNudge();
    const before = engine.ledger();

    expect(engine.checkEdit(id, edited)).toEqual(expected);
    expect(engine.ledger()).toEqual(before);

    const decision: Decision = { kind: 'send', verdict: 'approve', edited };
    if (expected.ok) {
      await engine.decide(id, decision);
      expect(mail.sent).toHaveLength(1);
    } else {
      await expect(engine.decide(id, decision)).rejects.toThrow(`${expected.problem.code} "${expected.problem.found}"`);
      expect(engine.ledger()).toEqual(before);
      expect(mail.sent).toEqual([]);
    }
  });

  it('uses the customer name and title of the Invoice for a Reminder', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing() });
    await invoiceFor(s.engine, 'Q-1', 100000, customer({ name: 'Klíma 2000 Kft.', kind: 'company' }));
    await advanceTo(s.engine, 11);
    const id = sendProposals(s.engine)[0]!.id;

    expect(s.engine.checkEdit(id, { subject: 'Klíma 2000 Kft.', body: 'Még fizetendő: {outstandingAmount}.' + REQUIRED_DETAILS.reminder })).toEqual({ ok: true });
    expect(s.engine.checkEdit(id, { subject: 'Klíma 2001', body: 'Még fizetendő: {outstandingAmount}.' })).toEqual({ ok: false, problem: { code: 'digit', found: '2001' } });
    expect(s.engine.checkEdit(id, { subject: 'S', body: 'Kelte: {quoteDate}' })).toEqual({ ok: false, problem: { code: 'slot-not-allowed', found: '{quoteDate}' } });
  });

  it('is an error for an unknown Proposal, one that is not waiting, and one that is not a send Proposal', async () => {
    const { engine, id } = await waitingNudge();
    const edited = { subject: 'S', body: 'B' };
    expect(() => engine.checkEdit('P-99', edited)).toThrow(/no Proposal P-99/);

    await engine.decide(id, { kind: 'send', verdict: 'reject' });
    expect(() => engine.checkEdit(id, edited)).toThrow(/decided/);

    const replying = setup({ model: failingModel() });
    await replying.engine.sendQuote(quote('Q-1'));
    await replying.engine.receiveReply('Q-1', 'Mennyi lenne öt darabra?');
    const reply = replying.engine.view().proposals.find((p) => p.kind === 'reply')!;
    expect(() => replying.engine.checkEdit(reply.id, edited)).toThrow(/reply Proposal/);
  });
});

/** mulberry32: a small seeded generator, so every run checks the same Wordings. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickFrom<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

/** Sentences that pass on their own, look-alikes of number words included. */
const PASSING_SENTENCES = [
  'Kedves Péter!',
  'Szeretnénk érdeklődni, megkapta-e ajánlatunkat.',
  'Volt egy ötletünk, ami hatással lehet a választásra.',
  'Ezért írunk most újra.',
  'Hívjon fel bátran, ha kérdés merül fel.',
  'A hatékony hűtés fontos számunkra.',
  'Otthon is elérhető?',
  'Elnézést, ha félreértés történt.',
  'Örömmel válaszolunk minden kérdésére.',
  'A nyár felé járunk, érdemes időben dönteni.',
  'Néhány napja küldtük el.',
  'Dear Ms Szabó,',
  'We would like to check that our quote arrived.',
  'Feel free to reply with any question.',
  'This may have slipped your attention.',
  'One quick question about the job.',
  'Thank you for your time.',
  'Bruttó összeg: {grossAmount}.',
  'Ajánlat kelte: {quoteDate}.',
];

/** Each class with words to insert; the guard must name the class and the inserted text. */
const INSERTS: Record<'digit' | 'percent' | 'currency' | 'discount' | 'number-word' | 'date-word', readonly string[]> = {
  digit: ['7', '42', '127000', String.fromCharCode(0xff11, 0xff12), String.fromCharCode(0x664)],
  percent: ['%', 'százalék', 'százalékos', 'percent'],
  currency: ['Ft', 'forint', 'forintot', 'euró', 'eurós', '€', '$', 'HUF', 'EUR', 'dollar'],
  discount: ['kedvezmény', 'kedvezményt', 'engedmény', 'árengedmény', 'akció', 'ingyen', 'ingyenes', 'díjmentes', 'discount', 'rebate', 'complimentary'],
  'number-word': ['két', 'kettőt', 'három', 'háromszor', 'négy', 'öt', 'ötöt', 'hat', 'hét', 'tíz', 'tízezer', 'tizenöt', 'húsz', 'ötven', 'száz', 'ezer', 'millió', 'fél', 'féláron', 'two', 'three', 'twenty', 'hundred', 'thousand', 'half'],
  'date-word': ['hétfő', 'kedden', 'szerdán', 'csütörtökön', 'pénteken', 'péntekig', 'szombaton', 'vasárnap', 'január', 'júniusban', 'decemberig', 'Monday', 'Friday', 'January', 'October'],
};

function stripAccents(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFD')) {
    const codePoint = ch.codePointAt(0) ?? 0;
    if (codePoint < 0x300 || codePoint > 0x36f) out += ch;
  }
  return out.normalize('NFC');
}

// Unaccented, "fél" (half) is "fel" (up), an everyday word the guard lets through on purpose.
const UNACCENTED_IS_ANOTHER_WORD = new Set(['fél']);

/** How a Model might write the word: as is, capitalized, shouting, or without its accents. */
function vary(random: () => number, word: string): string {
  const ways = UNACCENTED_IS_ANOTHER_WORD.has(word) ? 3 : 4;
  switch (Math.floor(random() * ways)) {
    case 0:
      return word;
    case 1:
      return word.charAt(0).toUpperCase() + word.slice(1);
    case 2:
      return word.toUpperCase();
    default:
      return stripAccents(word);
  }
}

describe('generated Wordings', () => {
  const request: WordingRequest = { purpose: 'nudge', step: 1, customer: { name: 'Kovács Péter', kind: 'person' }, jobTitle: 'Split klíma telepítése', language: 'hu' };

  it('every passing sentence passes on its own', () => {
    for (const sentence of PASSING_SENTENCES) {
      expect(checkWording({ subject: 'Ajánlatunk', body: sentence + REQUIRED_DETAILS.nudge }, request), sentence).toEqual({ ok: true });
    }
  });

  it('a violation of each class inserted at a random word boundary is always rejected with its class and text (600 Wordings)', () => {
    const random = seeded(20261124);
    let checked = 0;
    for (const [code, words] of Object.entries(INSERTS) as [WordingProblemCode, readonly string[]][]) {
      for (let i = 0; i < 100; i++) {
        const sentence = pickFrom(random, PASSING_SENTENCES).split(' ');
        const inserted = vary(random, pickFrom(random, words));
        const at = Math.floor(random() * (sentence.length + 1));
        const punctuation = pickFrom(random, ['', ',', '.', '!', ':']);
        sentence.splice(at, 0, inserted + punctuation);
        const text = sentence.join(' ');
        const inSubject = random() < 0.25;
        const wording = inSubject ? { subject: text, body: 'Kedves Péter!' } : { subject: 'Ajánlatunk', body: text };

        expect(checkWording(wording, request), text).toEqual({ ok: false, problem: { code, found: inserted } });
        checked++;
      }
    }
    expect(checked).toBe(600);
  });

  it('random recombinations of passing sentences always pass (400 Wordings)', () => {
    const random = seeded(7);
    for (let i = 0; i < 400; i++) {
      const count = 1 + Math.floor(random() * 6);
      const lines: string[] = [];
      for (let j = 0; j < count; j++) lines.push(pickFrom(random, PASSING_SENTENCES));
      const body = lines.join(random() < 0.5 ? ' ' : LF);
      const subject = pickFrom(random, PASSING_SENTENCES);
      expect(checkWording({ subject, body: body + REQUIRED_DETAILS.nudge }, request), body).toEqual({ ok: true });
    }
  });
});

describe('the digit and currency tables', () => {
  // Built from the runtime's Unicode data without writing a backslash in source.
  const property = (name: string) => new RegExp('^' + String.fromCharCode(92) + 'p{' + name + '}$', 'u');

  it('every decimal digit the runtime knows is rejected as a digit', () => {
    const digit = property('Nd');
    for (let codePoint = 0; codePoint < 0x110000; codePoint++) {
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue;
      const ch = String.fromCodePoint(codePoint);
      if (!digit.test(ch)) continue;
      expect(checkWording({ subject: 'S', body: `Csak ${ch} nap` }, { purpose: 'nudge', step: 1, customer: { name: 'N', kind: 'person' }, jobTitle: 'T', language: 'hu' as Language }), codePoint.toString(16)).toEqual({
        ok: false,
        problem: { code: 'digit', found: ch },
      });
    }
  });

  it('every currency symbol the runtime knows is rejected as currency', () => {
    const currency = property('Sc');
    for (let codePoint = 0; codePoint < 0x110000; codePoint++) {
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue;
      const ch = String.fromCodePoint(codePoint);
      if (!currency.test(ch)) continue;
      expect(checkWording({ subject: 'S', body: `Csak ${ch} kell` }, { purpose: 'nudge', step: 1, customer: { name: 'N', kind: 'person' }, jobTitle: 'T', language: 'hu' }), codePoint.toString(16)).toEqual({
        ok: false,
        problem: { code: 'currency', found: ch },
      });
    }
  });
});
