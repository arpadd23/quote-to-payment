// The Wording check's required slots: a Wording that leaves out a slot its purpose requires
// never goes out. From the Model it becomes a wording-rejected Proposal with the standard
// Wording, also in a Category that goes alone; from the Approver's edit it is refused, and
// nothing is recorded. A customer who paid part of an Invoice is therefore always told the
// outstanding Amount (never-event 3).

import { describe, expect, it } from 'vitest';
import { checkWording, REQUIRED_SLOTS } from './index';
import type { Category, Engine, Proposal, SlotName, Wording, WordingRequest } from './index';
import { acceptingModel, advanceTo, allNudgesAlone, invoiceFor, nb, quote, recordingInvoicing, setup, without, wordingModel } from './test-fakes';

const LF = String.fromCharCode(10);
const allRemindersAlone: readonly Category[] = ['reminder-1', 'reminder-2'];
type SendProposal = Extract<Proposal, { kind: 'send' }>;

function sendProposals(engine: Engine): SendProposal[] {
  return engine.view().proposals.flatMap((p) => (p.kind === 'send' ? [p] : []));
}

/** A Model Nudge as the prompt asks for one: every slot a Nudge carries on a detail line of its own. */
const FULL_NUDGE: Wording = {
  subject: 'Ajánlatunk',
  body: ['Tisztelt Kovács Péter!', '', 'Szeretnénk érdeklődni, megérkezett-e ajánlatunk.', '', 'Ajánlat kelte: {quoteDate}', 'Bruttó összeg: {grossAmount}', '', 'Köszönjük!'].join(LF),
};

/** A Model Reminder as the prompt asks for one, the days overdue in a sentence. */
const FULL_REMINDER: Wording = {
  subject: 'Fizetési emlékeztető',
  body: [
    'Tisztelt Kovács Péter!',
    '',
    'A számla fizetési határideje {daysOverdue} napja lejárt.',
    '',
    'Számlaszám: {invoiceNumber}',
    'Fizetési határidő: {dueDate}',
    'Bruttó összeg: {grossAmount}',
    'Még fizetendő: {outstandingAmount}',
    '',
    'Köszönjük!',
  ].join(LF),
};

const nudgeRequest: WordingRequest = { purpose: 'nudge', step: 1, customer: { name: 'Kovács Péter', kind: 'person' }, jobTitle: 'Split klíma telepítése', language: 'hu' };
const reminderRequest: WordingRequest = { ...nudgeRequest, purpose: 'reminder' };

describe('checkWording: required slots', () => {
  it('the core’s public entry lists the slots each purpose requires, in the order a missing one is reported', () => {
    expect(REQUIRED_SLOTS).toEqual({ nudge: ['quoteDate', 'grossAmount'], reminder: ['invoiceNumber', 'outstandingAmount', 'dueDate', 'daysOverdue'] });
  });

  it('passes a full Nudge and a full Reminder', () => {
    expect(checkWording(FULL_NUDGE, nudgeRequest)).toEqual({ ok: true });
    expect(checkWording(FULL_REMINDER, reminderRequest)).toEqual({ ok: true });
  });

  it('a Nudge without {quoteDate} fails with missing-slot, naming the slot', () => {
    expect(checkWording({ subject: 'Ajánlatunk', body: 'Bruttó összeg: {grossAmount}' }, nudgeRequest)).toEqual({
      ok: false,
      problem: { code: 'missing-slot', found: '{quoteDate}' },
    });
  });

  it('counts a required slot in the subject as present', () => {
    expect(checkWording({ subject: 'Ajánlatunk, kelte: {quoteDate}', body: 'Bruttó összeg: {grossAmount}' }, nudgeRequest)).toEqual({ ok: true });
    expect(checkWording({ subject: 'Fizetési emlékeztető: {invoiceNumber}', body: without(FULL_REMINDER, 'invoiceNumber').body }, reminderRequest)).toEqual({ ok: true });
  });

  it('names the first missing slot in the order quote date, gross Amount; invoice number, outstanding Amount, due date, days overdue', () => {
    const bare = { subject: 'Tárgy', body: 'Tisztelt Kovács Péter!' };
    expect(checkWording(bare, nudgeRequest)).toEqual({ ok: false, problem: { code: 'missing-slot', found: '{quoteDate}' } });
    expect(checkWording(bare, reminderRequest)).toEqual({ ok: false, problem: { code: 'missing-slot', found: '{invoiceNumber}' } });
    const noDates = without(without(FULL_REMINDER, 'daysOverdue'), 'dueDate');
    expect(checkWording(noDates, reminderRequest)).toEqual({ ok: false, problem: { code: 'missing-slot', found: '{dueDate}' } });
    expect(checkWording(without(FULL_REMINDER, 'outstandingAmount'), reminderRequest)).toEqual({ ok: false, problem: { code: 'missing-slot', found: '{outstandingAmount}' } });
  });

  it('runs after every other check, so a Wording that breaks another rule is named by that rule', () => {
    const noDate = without(FULL_NUDGE, 'quoteDate');
    expect(checkWording({ ...noDate, body: `${noDate.body} Fizessen 5 napon belül.` }, nudgeRequest)).toEqual({ ok: false, problem: { code: 'digit', found: '5' } });
    expect(checkWording({ ...noDate, body: `${noDate.body} Három napja írtunk.` }, nudgeRequest)).toEqual({ ok: false, problem: { code: 'number-word', found: 'Három' } });
    expect(checkWording({ ...noDate, body: `${noDate.body} Határidő: {dueDate}` }, nudgeRequest)).toEqual({ ok: false, problem: { code: 'slot-not-allowed', found: '{dueDate}' } });
    expect(checkWording({ ...noDate, body: `${noDate.body} {kedvezmeny}` }, nudgeRequest)).toEqual({ ok: false, problem: { code: 'unknown-slot', found: '{kedvezmeny}' } });
    expect(checkWording({ ...noDate, body: `${noDate.body} {grossAmount` }, nudgeRequest)).toEqual({ ok: false, problem: { code: 'unmatched-brace', found: '{' } });
    expect(checkWording({ subject: ' ', body: noDate.body }, nudgeRequest)).toEqual({ ok: false, problem: { code: 'empty', found: '' } });
  });
});

describe('a Model Wording without a required slot is never sent', () => {
  const nudgeSlots: SlotName[] = ['quoteDate', 'grossAmount'];
  const reminderSlots: SlotName[] = ['invoiceNumber', 'outstandingAmount', 'dueDate', 'daysOverdue'];

  it.each(nudgeSlots)('Nudge without {%s}: recorded as wording-rejected, the standard Wording is proposed though nudge-1 goes alone', async (slot) => {
    const model = wordingModel(() => without(FULL_NUDGE, slot));
    const { engine, mail } = setup({ model, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
      expect.objectContaining({ purpose: 'nudge', about: 'Q-1', step: 1, wording: without(FULL_NUDGE, slot), problem: { code: 'missing-slot', found: `{${slot}}` } }),
    ]);
    expect(sendProposals(engine)).toEqual([
      expect.objectContaining({ status: 'waiting', reason: 'wording-rejected', wording: expect.objectContaining({ subject: 'Megérkezett az ajánlatunk? – Split klíma telepítése' }) }),
    ]);
  });

  it.each(reminderSlots)('Reminder without {%s}: recorded as wording-rejected, the standard Wording is proposed though reminder-1 goes alone', async (slot) => {
    const model = acceptingModel(() => without(FULL_REMINDER, slot));
    const { engine, mail } = setup({ model, invoicing: recordingInvoicing(), alone: allRemindersAlone });
    const invoiceId = await invoiceFor(engine, 'Q-1');
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
      expect.objectContaining({ purpose: 'reminder', about: invoiceId, step: 1, wording: without(FULL_REMINDER, slot), problem: { code: 'missing-slot', found: `{${slot}}` } }),
    ]);
    expect(sendProposals(engine)).toEqual([
      expect.objectContaining({ status: 'waiting', reason: 'wording-rejected', wording: expect.objectContaining({ subject: 'Fizetési emlékeztető: {invoiceNumber} – Split klíma telepítése' }) }),
    ]);
  });

  it('never-event 3: on a part-paid Invoice, a Reminder without {outstandingAmount} becomes a Proposal with the standard Wording, which asks for what is left', async () => {
    const model = acceptingModel(() => without(FULL_REMINDER, 'outstandingAmount'));
    const { engine, mail } = setup({ model, invoicing: recordingInvoicing(), alone: allRemindersAlone });
    // Net 1050 is 1334 gross; 1000 is paid after the due day 8, before the first Reminder on day 11.
    const invoiceId = await invoiceFor(engine, 'Q-1', 1050);
    await advanceTo(engine, 9);
    await engine.receivePayment(invoiceId, 1000);
    expect(engine.view().invoices[0]).toMatchObject({ status: 'part-paid', outstandingAmount: 334 });
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().find((e) => e.type === 'wording-rejected')).toMatchObject({
      purpose: 'reminder',
      about: invoiceId,
      step: 1,
      problem: { code: 'missing-slot', found: '{outstandingAmount}' },
    });
    const [proposal] = sendProposals(engine);
    expect(proposal).toMatchObject({ status: 'waiting', reason: 'wording-rejected', wording: { subject: 'Fizetési emlékeztető: {invoiceNumber} – Split klíma telepítése' } });
    expect(proposal?.slots).toMatchObject({ outstandingAmount: nb('334_Ft'), grossAmount: nb('1_334_Ft') });
    expect(proposal?.message.body).toContain(nb('Még fizetendő: 334_Ft'));

    await engine.decide(proposal!.id, { kind: 'send', verdict: 'approve' });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.body).toContain(nb('Még fizetendő: 334_Ft'));
  });
});

describe('an Approver’s edit without a required slot is refused', () => {
  it('Nudge: checkEdit names the slot; decide throws, records nothing and sends nothing; the Proposal keeps waiting and the full edit goes out', async () => {
    const { engine, mail } = setup({ model: wordingModel(() => FULL_NUDGE) });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const [waiting] = sendProposals(engine);
    const before = engine.ledger();
    const edited = without(FULL_NUDGE, 'grossAmount');

    expect(engine.checkEdit(waiting!.id, edited)).toEqual({ ok: false, problem: { code: 'missing-slot', found: '{grossAmount}' } });
    await expect(engine.decide(waiting!.id, { kind: 'send', verdict: 'approve', edited })).rejects.toThrow('missing-slot "{grossAmount}"');
    expect(engine.ledger()).toEqual(before);
    expect(mail.sent).toEqual([]);
    expect(sendProposals(engine)[0]?.status).toBe('waiting');

    await engine.decide(waiting!.id, { kind: 'send', verdict: 'approve', edited: { ...FULL_NUDGE, subject: 'Rövid kérdés' } });
    expect(mail.sent.map((m) => m.subject)).toEqual(['Rövid kérdés']);
  });

  it('Reminder on a part-paid Invoice: an edit that drops {outstandingAmount} is refused the same way', async () => {
    const { engine, mail } = setup({ model: acceptingModel(() => FULL_REMINDER), invoicing: recordingInvoicing() });
    const invoiceId = await invoiceFor(engine, 'Q-1', 1050);
    await advanceTo(engine, 11);
    await engine.receivePayment(invoiceId, 1000);
    const [waiting] = sendProposals(engine);
    expect(waiting?.reason).toBe('category-asks');
    const before = engine.ledger();
    const edited = without(FULL_REMINDER, 'outstandingAmount');

    expect(engine.checkEdit(waiting!.id, edited)).toEqual({ ok: false, problem: { code: 'missing-slot', found: '{outstandingAmount}' } });
    await expect(engine.decide(waiting!.id, { kind: 'send', verdict: 'approve', edited })).rejects.toThrow('missing-slot "{outstandingAmount}"');
    expect(engine.ledger()).toEqual(before);
    expect(mail.sent).toEqual([]);
    expect(sendProposals(engine)[0]?.status).toBe('waiting');
  });
});
