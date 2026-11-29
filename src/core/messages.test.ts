import { describe, expect, it } from 'vitest';
import type { Engine, EngineOptions, OutgoingMessage, Wording } from './index';
import {
  acceptingModel,
  advanceTo,
  allNudgesAlone,
  customer,
  failingModel,
  flakyMail,
  invoiceFor,
  nb,
  quote,
  rebuilt,
  recordingInvoicing,
  setup,
  signed,
  wordingModel,
} from './test-fakes';

const amountAndDate = wordingModel(() => ({
  subject: 'Our quote',
  body: 'Total {grossAmount}, dated {quoteDate}.',
}));

/** Sends one Quote on `sentOn` and returns the first Nudge that goes out alone. */
async function firstNudge(
  overrides: Partial<EngineOptions>,
  input: { netAmount?: number; sentOn?: number } = {},
): Promise<OutgoingMessage> {
  const { engine, mail } = setup({ model: amountAndDate, alone: allNudgesAlone, ...overrides });
  const sentOn = input.sentOn ?? 0;
  await advanceTo(engine, Math.max(sentOn, 0));
  await engine.sendQuote(quote('Q-1', { ...input, sentOn }));
  await advanceTo(engine, Math.max(sentOn, 0) + 30);
  const message = mail.sent[0];
  if (!message) throw new Error('no Nudge went out');
  return message;
}

describe('Amounts in messages', () => {
  // Gross = net + 27% VAT rounded half up to a whole forint, worked out by hand.
  // The underscores in `printed` are non-breaking spaces (see nb in test-fakes).
  const cases: [net: number, printed: string, gross: number][] = [
    [100000, '127_000_Ft', 127000],
    [127000, '161_290_Ft', 161290],
    [50, '64_Ft', 64], // VAT 13.5 rounds up
    [150, '191_Ft', 191], // VAT 40.5 rounds up
    [1050, '1_334_Ft', 1334], // VAT 283.5 rounds up
    [1001, '1_271_Ft', 1271], // VAT 270.27 rounds down
    [37, '47_Ft', 47], // VAT 9.99 rounds up
    [999999, '1_269_999_Ft', 1269999], // VAT 269999.73 rounds up
  ];

  it.each(cases)('never-event 3: net %i prints as %s, the gross Amount in the Ledger', async (net, printed, gross) => {
    const { engine, mail } = setup({ model: amountAndDate, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1', { netAmount: net }));
    await advanceTo(engine, 2);

    const recorded = engine.ledger().find((e) => e.type === 'quote-sent');
    expect(recorded).toMatchObject({ netAmount: net, grossAmount: gross });
    expect(mail.sent[0]?.body).toBe(signed(nb(`Total ${printed}, dated 2026. június 1.`)));
    const printedForints = Number(printed.replace('_Ft', '').replaceAll('_', ''));
    expect(printedForints).toBe(recorded?.type === 'quote-sent' ? recorded.grossAmount : NaN);
  });

  it('prints Amounts in English as HUF with comma thousands', async () => {
    const message = await firstNudge({ language: 'en' }, { netAmount: 999999 });
    expect(message.body).toBe(signed(nb('Total HUF_1,269,999, dated 1 June 2026.')));
  });

  it('a mail client cannot split an Amount: its only spaces are non-breaking, in both languages', async () => {
    for (const language of ['hu', 'en'] as const) {
      const { engine, mail } = setup({ model: wordingModel(() => ({ subject: 'S {quoteDate}', body: '{grossAmount}' })), alone: allNudgesAlone, language });
      await engine.sendQuote(quote('Q-1', { netAmount: 999999 }));
      await advanceTo(engine, 2);

      const printed = mail.sent[0]?.body.split(String.fromCharCode(10))[0] ?? '';
      expect(printed).toBe(language === 'hu' ? nb('1_269_999_Ft') : nb('HUF_1,269,999'));
      expect(printed).not.toContain(' ');
    }
  });

  it('follows an overridden VAT percent', async () => {
    const message = await firstNudge({ rules: { vatPercent: 5 } }, { netAmount: 1010 });
    // 5% of 1010 is 50.5, which rounds up to 51.
    expect(message.body).toContain(nb('Total 1_061_Ft'));
  });

  it('shows net, VAT and gross on the Quote in the view', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1', { netAmount: 1050 }));
    expect(engine.view().quotes[0]).toMatchObject({ netAmount: 1050, vatAmount: 284, grossAmount: 1334 });
  });
});

describe('slot values travel with the message', () => {
  it('a send Proposal carries the text filled into each slot its Wording uses, and the message stays filled', async () => {
    const { engine } = setup({ model: amountAndDate });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(engine.view().proposals[0]).toMatchObject({
      wording: { subject: 'Our quote', body: 'Total {grossAmount}, dated {quoteDate}.' },
      slots: { grossAmount: nb('127_000_Ft'), quoteDate: '2026. június 1.' },
      message: { body: signed(nb('Total 127_000_Ft, dated 2026. június 1.')) },
    });
  });

  it('the Entry of a message sent alone carries exactly the slots its Wording uses', async () => {
    // A Nudge: its Wording carries both slots a Nudge has.
    const nudging = setup({ model: wordingModel(() => ({ subject: 'Hello', body: 'Total {grossAmount}, dated {quoteDate}.' })), alone: allNudgesAlone });
    await nudging.engine.sendQuote(quote('Q-1', { netAmount: 1050 }));
    await advanceTo(nudging.engine, 2);

    const nudges = nudging.engine.ledger().flatMap((e) => (e.type === 'nudge-sent' ? [e.slots] : []));
    expect(nudges).toEqual([{ grossAmount: nb('1_334_Ft'), quoteDate: '2026. június 1.' }]);

    // A Reminder whose Wording leaves out the optional gross Amount: the Entry has no grossAmount.
    const reminderWording = { subject: 'Számla {invoiceNumber}', body: 'Még nyitott: {outstandingAmount}, lejárt {dueDate}, {daysOverdue} napja.' };
    const reminding = setup({ model: acceptingModel(() => reminderWording), invoicing: recordingInvoicing(), alone: ['reminder-1'] });
    // Issued on day 0 for net 100000 (127000 gross), due on day 8; the first Reminder goes out on day 11.
    const invoiceId = await invoiceFor(reminding.engine, 'Q-1');
    await advanceTo(reminding.engine, 11);

    const reminders = reminding.engine.ledger().flatMap((e) => (e.type === 'reminder-sent' ? [e.slots] : []));
    expect(reminders).toEqual([{ invoiceNumber: invoiceId, outstandingAmount: nb('127_000_Ft'), dueDate: '2026. június 9.', daysOverdue: '3' }]);
  });

  it('an edited Reminder Wording gets its own slots when sent, and the decided Proposal shows the message and slots as sent', async () => {
    // The Proposal's Wording carries the optional gross Amount; the edit leaves it out.
    const proposed = { subject: 'Számla: {invoiceNumber}', body: 'Bruttó {grossAmount}, még fizetendő {outstandingAmount}. Határidő: {dueDate}, {daysOverdue} napja lejárt.' };
    const edited = { subject: 'Számla: {invoiceNumber}', body: 'Még fizetendő: {outstandingAmount}. Határidő: {dueDate}, {daysOverdue} napja lejárt.' };
    const { engine, mail } = setup({ model: acceptingModel(() => proposed), invoicing: recordingInvoicing() });
    // Issued on day 0 for net 100000 (127000 gross), due on day 8: raised on day 11, approved on day 13.
    const invoiceId = await invoiceFor(engine, 'Q-1');
    await advanceTo(engine, 11);
    const waiting = engine.view().proposals.find((p) => p.kind === 'send' && p.status === 'waiting')!;
    await advanceTo(engine, 13);
    await engine.decide(waiting.id, { kind: 'send', verdict: 'approve', edited });

    const sent = engine.ledger().find((e) => e.type === 'reminder-sent');
    expect(sent).toMatchObject({
      message: { subject: `Számla: ${invoiceId}`, body: signed(nb('Még fizetendő: 127_000_Ft. Határidő: 2026. június 9., 5 napja lejárt.')) },
      slots: { invoiceNumber: invoiceId, outstandingAmount: nb('127_000_Ft'), dueDate: '2026. június 9.', daysOverdue: '5' },
    });
    expect(sent?.type === 'reminder-sent' && Object.keys(sent.slots).sort()).toEqual(['daysOverdue', 'dueDate', 'invoiceNumber', 'outstandingAmount']);
    const decided = engine.view().proposals.find((p) => p.id === waiting.id);
    expect(decided).toMatchObject({ status: 'decided', wording: edited });
    expect(decided?.kind === 'send' && decided.message).toEqual(sent?.type === 'reminder-sent' && sent.message);
    expect(decided?.kind === 'send' && decided.slots).toEqual(sent?.type === 'reminder-sent' && sent.slots);
    expect(mail.sent).toEqual([sent?.type === 'reminder-sent' && sent.message]);
    // The audit record of what was first proposed keeps the rendering of the day it was raised.
    expect(engine.ledger().find((e) => e.type === 'proposal-raised' && e.proposal.kind === 'send')).toMatchObject({
      proposal: { slots: { grossAmount: nb('127_000_Ft'), outstandingAmount: nb('127_000_Ft'), invoiceNumber: invoiceId, dueDate: '2026. június 9.', daysOverdue: '3' } },
    });
  });
});

describe('a sent message records its Wording', () => {
  const sentEntries = (engine: Engine) => engine.ledger().filter((e) => e.type === 'nudge-sent' || e.type === 'reminder-sent');

  it('a Nudge that went alone carries the Model’s Wording', async () => {
    const { engine } = setup({ model: amountAndDate, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(sentEntries(engine)).toEqual([
      expect.objectContaining({ type: 'nudge-sent', wording: { subject: 'Our quote', body: 'Total {grossAmount}, dated {quoteDate}.' } }),
    ]);
  });

  it('a Nudge that went alone after the Model failed carries the standard Wording it was made from', async () => {
    const { engine } = setup({ model: failingModel(), alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    const [sent] = sentEntries(engine);
    expect(sent?.type === 'nudge-sent' && sent.wording.body).toContain('{grossAmount}');
    expect(sent?.type === 'nudge-sent' && sent.message.body).not.toContain('{');
  });

  it('an approved Nudge carries the Wording the Proposal held', async () => {
    const { engine } = setup({ model: amountAndDate });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });

    expect(sentEntries(engine)).toEqual([
      expect.objectContaining({ wording: { subject: 'Our quote', body: 'Total {grossAmount}, dated {quoteDate}.' } }),
    ]);
  });

  it('a Nudge approved with an edit carries the edited Wording, and the decided Proposal shows it', async () => {
    const { engine } = setup({ model: amountAndDate });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const edited = { subject: 'Kelte: {quoteDate}', body: 'Szia! Összesen {grossAmount}.' };
    await engine.decide('P-1', { kind: 'send', verdict: 'approve', edited });

    expect(sentEntries(engine)).toEqual([expect.objectContaining({ wording: edited })]);
    expect(engine.view().proposals[0]).toMatchObject({ wording: edited, message: { subject: 'Kelte: 2026. június 1.' } });
    // The record of what was first proposed keeps the Model's Wording.
    expect(engine.ledger().find((e) => e.type === 'proposal-raised')).toMatchObject({
      proposal: { wording: { subject: 'Our quote', body: 'Total {grossAmount}, dated {quoteDate}.' } },
    });
  });

  it('a Reminder, alone or approved, carries its Wording too', async () => {
    const reminderWording = { subject: 'Számla {invoiceNumber}', body: 'Még nyitott: {outstandingAmount}, lejárt {dueDate}, {daysOverdue} napja.' };
    const model = acceptingModel((request) =>
      request.purpose === 'reminder' ? reminderWording : { subject: 'S', body: 'Total {grossAmount}.' },
    );
    for (const alone of [['reminder-1'], []] as const) {
      const { engine } = setup({ model, invoicing: recordingInvoicing(), alone });
      await invoiceFor(engine, 'Q-1');
      await advanceTo(engine, 8 + 3);
      const waiting = engine.view().proposals.find((p) => p.status === 'waiting' && p.kind === 'send' && p.purpose === 'reminder');
      if (waiting) await engine.decide(waiting.id, { kind: 'send', verdict: 'approve' });

      expect(sentEntries(engine).filter((e) => e.type === 'reminder-sent')).toEqual([expect.objectContaining({ wording: reminderWording })]);
    }
  });

  it('an engine resumed from the Ledger shows the same Wordings', async () => {
    const built = setup({ model: amountAndDate });
    await built.engine.sendQuote(quote('Q-1'));
    await advanceTo(built.engine, 2);
    await built.engine.decide('P-1', { kind: 'send', verdict: 'approve', edited: { subject: 'Szia', body: 'Összesen {grossAmount}, kelte {quoteDate}.' } });

    expect(rebuilt(built).view()).toEqual(built.engine.view());
  });
});

describe('when the Mail port fails', () => {
  const twoQuotes = async (engine: Engine) => {
    await engine.sendQuote(quote('Q-1'));
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@pelda.example' }) }));
    await engine.sendQuote(quote('Q-3', { customer: customer({ id: 'C-3', email: 'c@pelda.example' }) }));
  };

  it('in the morning run: the failure is recorded, the message becomes a send-failed Proposal, and the run carries on', async () => {
    const mail = flakyMail((m) => m.to === 'b@pelda.example');
    const { engine } = setup({ mail, alone: allNudgesAlone });
    await twoQuotes(engine);
    await advanceTo(engine, 2);

    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1', 'nudge:Q-3:1']);
    expect(engine.ledger().find((e) => e.type === 'mail-failed')).toMatchObject({
      day: 2,
      purpose: 'nudge',
      about: 'Q-2',
      step: 1,
      problem: 'mail server refused b@pelda.example',
    });
    const proposal = engine.view().proposals[0];
    expect(engine.view().proposals).toHaveLength(1);
    expect(proposal).toMatchObject({ kind: 'send', about: 'Q-2', step: 1, reason: 'send-failed', status: 'waiting' });
    expect(proposal?.kind === 'send' && proposal.message).toEqual(mail.tried[1]);
    expect(engine.view().quotes.map((q) => q.nudgesSent)).toEqual([[1], [], [1]]);
  });

  it('the failed step is neither sent nor proposed again on a later day, even when the Mail port works again', async () => {
    const mail = flakyMail((m) => m.to === 'b@pelda.example');
    const { engine } = setup({ mail, alone: allNudgesAlone });
    await twoQuotes(engine);
    await advanceTo(engine, 2);
    mail.refuse(() => false);
    await advanceTo(engine, 4);

    expect(mail.tried.filter((m) => m.key === 'nudge:Q-2:1')).toHaveLength(1);
    expect(engine.view().proposals.filter((p) => p.kind === 'send' && p.about === 'Q-2')).toHaveLength(1);

    // Step 2 for Q-2 comes due as usual and withdraws the waiting step-1 Proposal.
    await advanceTo(engine, 5);
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1', 'nudge:Q-3:1', 'nudge:Q-1:2', 'nudge:Q-2:2', 'nudge:Q-3:2']);
    expect(engine.view().proposals[0]?.status).toBe('withdrawn');
  });

  it('a send-failed Proposal is approved like any other and the message then goes out once', async () => {
    const mail = flakyMail((m) => m.to === 'b@pelda.example');
    const { engine } = setup({ mail, alone: allNudgesAlone });
    await twoQuotes(engine);
    await advanceTo(engine, 2);
    mail.refuse(() => false);
    const proposal = engine.view().proposals[0]!;

    await engine.decide(proposal.id, { kind: 'send', verdict: 'approve' });
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1', 'nudge:Q-3:1', 'nudge:Q-2:1']);
    expect(engine.view().approvalLine['nudge-1'].cleanRun).toBe(1);
  });

  it('in decide: the command fails, nothing is recorded, and the Proposal keeps waiting', async () => {
    const mail = flakyMail(() => true);
    const { engine } = setup({ mail });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const before = engine.ledger();

    await expect(engine.decide('P-1', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/refused/);
    await expect(
      engine.decide('P-1', { kind: 'send', verdict: 'approve', edited: { subject: 'S', body: '{grossAmount} {quoteDate}' } }),
    ).rejects.toThrow(/refused/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().proposals[0]?.status).toBe('waiting');
    expect(engine.view().approvalLine['nudge-1'].cleanRun).toBe(0);

    mail.refuse(() => false);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1']);
  });
});

describe('dates in messages', () => {
  it.each([
    ['2026-06-01', 2, 'hu', '2026. június 3.'],
    ['2026-06-01', 2, 'en', '3 June 2026'],
    ['2026-12-30', 3, 'hu', '2027. január 2.'],
    ['2026-03-01', -1, 'hu', '2026. február 28.'],
    ['2028-03-01', -1, 'hu', '2028. február 29.'],
    ['2028-03-01', -1, 'en', '29 February 2028'],
    ['2026-10-15', -20, 'hu', '2026. szeptember 25.'],
  ] as const)('startDate %s, sent on day %i, prints in %s as %s', async (startDate, sentOn, language, printed) => {
    const message = await firstNudge({ startDate, language }, { sentOn });
    expect(message.body).toContain(`dated ${printed}`);
  });

  it('a Hungarian date at the end of a sentence keeps a single period', async () => {
    const message = await firstNudge({ language: 'hu' });
    expect(message.body).toBe(signed(nb('Total 127_000_Ft, dated 2026. június 1.')));
  });

  it('an English date at the end of a sentence keeps its period', async () => {
    const message = await firstNudge({ language: 'en' });
    expect(message.body).toBe(signed(nb('Total HUF_127,000, dated 1 June 2026.')));
  });

  it('refuses a startDate that is not a real YYYY-MM-DD date', () => {
    for (const startDate of ['2026-02-30', '2026-6-1', '01-06-2026', '']) {
      expect(() => setup({ startDate })).toThrow(/startDate/);
    }
  });
});

describe('the Model port', () => {
  it('a Model that throws leads to the standard Wording, and the Nudge still goes out', async () => {
    const { engine, mail } = setup({ model: failingModel(), alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.subject).toBe('Megérkezett az ajánlatunk? – Split klíma telepítése');
    expect(mail.sent[0]?.body).toContain(nb('Bruttó összeg: 127_000_Ft'));
    expect(engine.ledger().map((e) => e.type)).toContain('model-failed');
  });

  it('a Model that throws leads to the standard Wording in a Proposal when the Category asks', async () => {
    const { engine } = setup({ model: failingModel() });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(engine.view().proposals[0]).toMatchObject({
      kind: 'send',
      reason: 'category-asks',
      status: 'waiting',
      message: { subject: 'Megérkezett az ajánlatunk? – Split klíma telepítése' },
    });
  });

  it('a Model that returns something other than a Wording counts as failed', async () => {
    const model = { read: failingModel().read, word: async () => ({ text: 'hello' }) as unknown as Wording };
    const { engine, mail } = setup({ model, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent[0]?.body.startsWith('Tisztelt Kovács Péter!')).toBe(true);
    expect(engine.ledger().map((e) => e.type)).toContain('model-failed');
  });

  it('asks the Model with the step, the customer, the job title and the language', async () => {
    const requests: unknown[] = [];
    const model = wordingModel((request) => {
      requests.push(request);
      return { subject: 'Hello', body: 'Hello' };
    });
    const { engine } = setup({ model, language: 'en' });
    await engine.sendQuote(quote('Q-1', { customer: customer({ name: 'Hűs Kft.', kind: 'company' }) }));
    await advanceTo(engine, 5);

    expect(requests).toEqual([
      { purpose: 'nudge', step: 1, customer: { name: 'Hűs Kft.', kind: 'company' }, jobTitle: 'Split klíma telepítése', language: 'en' },
      { purpose: 'nudge', step: 2, customer: { name: 'Hűs Kft.', kind: 'company' }, jobTitle: 'Split klíma telepítése', language: 'en' },
    ]);
  });
});

describe('the standard Wordings', () => {
  const people = [
    customer({ name: 'Szabó Éva', kind: 'person' }),
    customer({ name: 'Északi Hűtés Kft.', kind: 'company' }),
  ];

  for (const language of ['hu', 'en'] as const) {
    for (const person of people) {
      it(`${language}, ${person.kind}: steps one to three name the customer and the job, uninflected, with no number of their own`, async () => {
        const { engine } = setup({ model: failingModel(), language });
        await engine.sendQuote(quote('Q-1', { customer: person, title: 'Hőszivattyú beépítése' }));
        await advanceTo(engine, 10);

        const proposals = engine.view().proposals.flatMap((p) => (p.kind === 'send' ? [p] : []));
        expect(proposals.map((p) => p.step)).toEqual([1, 2, 3]);
        const subjects = new Set(proposals.map((p) => p.wording.subject));
        expect(subjects.size).toBe(3);
        for (const proposal of proposals) {
          const { wording, message } = proposal;
          expect(`${wording.subject} ${wording.body}`).not.toMatch(/[0-9]/);
          expect(message.subject).toMatch(/ – Hőszivattyú beépítése$/);
          expect(message.body).toContain(person.name);
          expect(message.body).toContain(nb(language === 'hu' ? 'Bruttó összeg: 127_000_Ft' : 'Gross amount: HUF_127,000'));
          expect(message.body).toContain(language === 'hu' ? 'Ajánlat kelte: 2026. június 1.' : 'Quote date: 1 June 2026');
          expect(message.body).not.toMatch(/[{}]/);
        }
      });
    }
  }
});

describe('the guard on Wordings', () => {
  it.each([
    ['a slot a Nudge may not use', 'Pay by {dueDate}.', { code: 'slot-not-allowed', found: '{dueDate}' }],
    ['an unknown slot', 'Now only {discount}!', { code: 'unknown-slot', found: '{discount}' }],
    ['an unmatched brace', 'Total {grossAmount.', { code: 'unmatched-brace', found: '{' }],
    ['an empty body', '   ', { code: 'empty', found: '' }],
  ])('a Model Wording with %s becomes a wording-rejected Proposal with the standard text, even when the Category goes alone', async (_label, body, problem) => {
    const model = wordingModel(() => ({ subject: 'Quick question', body }));
    const { engine, mail } = setup({ model, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent).toEqual([]);
    const proposal = engine.view().proposals[0];
    expect(proposal).toMatchObject({ kind: 'send', step: 1, status: 'waiting', reason: 'wording-rejected' });
    if (proposal?.kind !== 'send') throw new Error('expected a send Proposal');
    expect(proposal.wording.subject).toBe('Megérkezett az ajánlatunk? – Split klíma telepítése');
    expect(proposal.message.body).toContain(nb('Bruttó összeg: 127_000_Ft'));
    expect(engine.ledger().find((e) => e.type === 'wording-rejected')).toMatchObject({
      about: 'Q-1',
      step: 1,
      wording: { subject: 'Quick question', body },
      problem,
    });
  });

  it('a slot in the subject is filled like one in the body', async () => {
    const model = wordingModel(() => ({ subject: 'Our quote of {quoteDate}', body: 'Hello {grossAmount}' }));
    const { engine, mail } = setup({ model, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent[0]?.subject).toBe('Our quote of 2026. június 1.');
  });
});

describe('the signature', () => {
  const LF = String.fromCharCode(10);

  it('goes under the body of a Model Wording after one blank line, in the Proposal and in the sent message', async () => {
    const model = wordingModel(() => ({ subject: 'S {quoteDate}', body: 'Total {grossAmount}.' }));
    const { engine, mail } = setup({ model, signature: 'Hideg Béla' + LF + 'Példa Klíma Kft.' });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    const proposal = engine.view().proposals[0];
    if (proposal?.kind !== 'send') throw new Error('expected a send Proposal');
    const expected = nb('Total 127_000_Ft.') + LF + LF + 'Hideg Béla' + LF + 'Példa Klíma Kft.';
    expect(proposal.message.body).toBe(expected);
    expect(proposal.wording.body).toBe('Total {grossAmount}.');

    await engine.decide(proposal.id, { kind: 'send', verdict: 'approve' });
    expect(mail.sent[0]?.body).toBe(expected);
  });

  it('goes under a standard Wording, which does not contain it', async () => {
    const { engine } = setup({ model: failingModel(), signature: 'Hideg Béla' });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    const proposal = engine.view().proposals[0];
    if (proposal?.kind !== 'send') throw new Error('expected a send Proposal');
    expect(proposal.message.body.endsWith('Köszönjük, és várjuk válaszát.' + LF + LF + 'Hideg Béla')).toBe(true);
    expect(proposal.wording.body).not.toContain('Hideg Béla');
  });

  it('goes under an edited Wording', async () => {
    const { engine, mail } = setup({ signature: 'Hideg Béla' });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve', edited: { subject: 'S {quoteDate} {grossAmount}', body: 'Kedves Péter!' } });

    expect(mail.sent[0]?.body).toBe('Kedves Péter!' + LF + LF + 'Hideg Béla');
  });

  it('keeps exactly one blank line above it when a Wording ends in blank lines of its own', async () => {
    const model = wordingModel(() => ({ subject: 'S {quoteDate} {grossAmount}', body: 'Hello.' + LF + LF + '  ' + LF }));
    const { engine, mail } = setup({ model, alone: allNudgesAlone, signature: 'Hideg Béla' });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent[0]?.body).toBe('Hello.' + LF + LF + 'Hideg Béla');
  });

  it('is required: an empty signature is refused', () => {
    expect(() => setup({ signature: '  ' })).toThrow(/signature/);
  });
});

describe('edits', () => {
  it('an edited Wording is what gets sent, with the slots filled by the core', async () => {
    const { engine, mail } = setup();
    await engine.sendQuote(quote('Q-1', { netAmount: 127000 }));
    await advanceTo(engine, 2);

    const edited = { subject: 'Rövid kérdés', body: 'Kedves Péter! Az ajánlat bruttó összege: {grossAmount}. Kelte: {quoteDate}' };
    await engine.decide('P-1', { kind: 'send', verdict: 'approve', edited });

    expect(mail.sent).toEqual([
      {
        key: 'nudge:Q-1:1',
        to: 'kovacs.peter@pelda.example',
        subject: 'Rövid kérdés',
        body: signed(nb('Kedves Péter! Az ajánlat bruttó összege: 161_290_Ft. Kelte: 2026. június 1.')),
      },
    ]);
    expect(engine.ledger().find((e) => e.type === 'nudge-sent')).toMatchObject({ message: mail.sent[0] });
  });

  it('an edited Wording that fails the guard is refused, nothing is sent and the Proposal keeps waiting', async () => {
    const { engine, mail } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const entriesBefore = engine.ledger().length;

    await expect(
      engine.decide('P-1', { kind: 'send', verdict: 'approve', edited: { subject: 'Hi', body: 'Pay by {dueDate}' } }),
    ).rejects.toThrow('slot-not-allowed "{dueDate}"');
    expect(mail.sent).toEqual([]);
    expect(engine.ledger()).toHaveLength(entriesBefore);
    expect(engine.view().proposals[0]?.status).toBe('waiting');

    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    expect(mail.sent).toHaveLength(1);
  });
});
