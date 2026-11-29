// "A waiting message is always current" (docs/core-interface.md): a waiting send Proposal
// holds a Wording; its message and slots are filled from the Ledger on the day they are
// looked at, and approving it sends exactly that.

import { describe, expect, it } from 'vitest';
import { createEngine } from './index';
import type { Engine, EngineOptions, Proposal } from './index';
import { acceptingModel, advanceTo, invoiceFor, nb, quote, rebuilt, recordingInvoicing, recordingMail, setup, signed, wordingModel } from './test-fakes';

type SendProposal = Extract<Proposal, { kind: 'send' }>;

function sendProposal(engine: Engine, id: string): SendProposal {
  const found = engine.view().proposals.find((p) => p.id === id);
  if (found?.kind !== 'send') throw new Error(`no send Proposal ${id}`);
  return found;
}

const overdueWording = acceptingModel(() => ({
  subject: 'Számla {invoiceNumber}, határidő {dueDate}',
  body: '{daysOverdue} napja lejárt, még fizetendő {outstandingAmount}.',
}));

/**
 * One Invoice issued on day 0, due on day 8: the first Reminder is due on day 11 (due+3).
 * P-1 is the reply Proposal the Approver decided to win Q-1, so the Reminders start at P-2.
 */
async function invoicedOnDayZero(overrides: Partial<EngineOptions> = {}, netAmount = 1050) {
  const s = setup({ model: overdueWording, invoicing: recordingInvoicing(), ...overrides });
  const invoiceId = await invoiceFor(s.engine, 'Q-1', netAmount);
  return { ...s, invoiceId };
}

describe('a waiting Reminder Proposal is filled on the day it is looked at', () => {
  it('raised on due+3 and approved on due+5: the view shows 5 days overdue on that day, and 5 is sent', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero();
    await advanceTo(engine, 11);
    expect(sendProposal(engine, 'P-2')).toMatchObject({ slots: { daysOverdue: '3' }, message: { body: signed(nb('3 napja lejárt, még fizetendő 1_334_Ft.')) } });

    await advanceTo(engine, 13);
    const onTheDay = sendProposal(engine, 'P-2');
    expect(onTheDay).toMatchObject({ status: 'waiting', raisedOn: 11, slots: { daysOverdue: '5' } });
    expect(onTheDay.message).toEqual({
      key: `reminder:${invoiceId}:1`,
      to: 'kovacs.peter@pelda.example',
      subject: `Számla ${invoiceId}, határidő 2026. június 9.`,
      body: signed(nb('5 napja lejárt, még fizetendő 1_334_Ft.')),
    });

    await engine.decide('P-2', { kind: 'send', verdict: 'approve' });
    expect(mail.sent).toEqual([onTheDay.message]);
    expect(engine.ledger().find((e) => e.type === 'reminder-sent')).toMatchObject({
      day: 13,
      message: onTheDay.message,
      slots: { daysOverdue: '5', outstandingAmount: nb('1_334_Ft'), invoiceNumber: invoiceId },
    });
  });

  it('a part Payment while it waits changes the outstanding Amount shown and sent, under the same Proposal id', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero();
    await advanceTo(engine, 11);
    await engine.receivePayment(invoiceId, 1000);

    expect(engine.view().proposals.map((p) => [p.id, p.status])).toEqual([
      ['P-1', 'decided'],
      ['P-2', 'waiting'],
    ]);
    // P-1 is the accept the Approver confirmed; the Reminder was raised once and never replaced.
    expect(engine.ledger().filter((e) => e.type === 'proposal-withdrawn' || e.type === 'proposal-raised')).toHaveLength(2);
    const waiting = sendProposal(engine, 'P-2');
    expect(waiting.slots).toMatchObject({ outstandingAmount: nb('334_Ft') });
    expect(waiting.message.body).toBe(signed(nb('3 napja lejárt, még fizetendő 334_Ft.')));

    await engine.decide('P-2', { kind: 'send', verdict: 'approve' });
    expect(mail.sent.map((m) => m.body)).toEqual([signed(nb('3 napja lejárt, még fizetendő 334_Ft.'))]);
    expect(engine.view().approvalLine['reminder-1'].cleanRun).toBe(1);
  });

  it('the proposal-raised Entry keeps the rendering of the day it was raised, as the record of what was first proposed', async () => {
    const { engine, invoiceId } = await invoicedOnDayZero();
    await advanceTo(engine, 11);
    await engine.receivePayment(invoiceId, 1000);
    await advanceTo(engine, 13);

    const raised = engine.ledger().find((e) => e.type === 'proposal-raised' && e.proposal.kind === 'send');
    expect(raised).toMatchObject({
      day: 11,
      proposal: { id: 'P-2', slots: { daysOverdue: '3', outstandingAmount: nb('1_334_Ft') }, message: { body: signed(nb('3 napja lejárt, még fizetendő 1_334_Ft.')) } },
    });
  });

  it('a rebuilt engine shows the same current message and sends the same on approval', async () => {
    const s = await invoicedOnDayZero();
    await advanceTo(s.engine, 11);
    await s.engine.receivePayment(s.invoiceId, 1000);
    await advanceTo(s.engine, 13);

    const mail = recordingMail();
    const { alone: _alone, firstDay: _firstDay, ...rest } = s.options;
    const resumed = createEngine({ ...rest, mail, entries: s.engine.ledger() });
    expect(resumed.view()).toEqual(s.engine.view());
    expect(rebuilt(s).view()).toEqual(s.engine.view());
    expect(sendProposal(resumed, 'P-2').message.body).toBe(signed(nb('5 napja lejárt, még fizetendő 334_Ft.')));

    await resumed.decide('P-2', { kind: 'send', verdict: 'approve' });
    await s.engine.decide('P-2', { kind: 'send', verdict: 'approve' });
    expect(mail.sent).toEqual(s.mail.sent);
    expect(resumed.view()).toEqual(s.engine.view());
  });
});

describe('a decided or withdrawn Proposal shows what became of it', () => {
  it('an approved one shows the message as sent, also days later', async () => {
    const { engine, mail } = await invoicedOnDayZero();
    await advanceTo(engine, 13);
    await engine.decide('P-2', { kind: 'send', verdict: 'approve' });
    await advanceTo(engine, 14);

    expect(sendProposal(engine, 'P-2')).toMatchObject({ status: 'decided', message: mail.sent[0], slots: { daysOverdue: '5' } });
  });

  it('one approved with an edit shows the edited message as sent, with its slots', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero();
    await advanceTo(engine, 13);
    const edited = { subject: 'Emlékeztető {invoiceNumber}, {dueDate}, {outstandingAmount}', body: 'Késés: {daysOverdue} nap.' };
    await engine.decide('P-2', { kind: 'send', verdict: 'approve', edited });
    await advanceTo(engine, 14);

    const decided = sendProposal(engine, 'P-2');
    expect(decided.message).toEqual(mail.sent[0]);
    expect(decided.message.body).toBe(signed('Késés: 5 nap.'));
    expect(decided.slots).toEqual({ daysOverdue: '5', invoiceNumber: invoiceId, dueDate: '2026. június 9.', outstandingAmount: nb('1_334_Ft') });
  });

  it('a rejected one shows the rendering stored when it was raised', async () => {
    const { engine } = await invoicedOnDayZero();
    await advanceTo(engine, 11);
    await advanceTo(engine, 13);
    await engine.decide('P-2', { kind: 'send', verdict: 'reject' });

    expect(sendProposal(engine, 'P-2')).toMatchObject({ status: 'decided', slots: { daysOverdue: '3' }, message: { body: signed(nb('3 napja lejárt, még fizetendő 1_334_Ft.')) } });
  });

  it('a withdrawn one shows the rendering stored when it was raised', async () => {
    const { engine } = await invoicedOnDayZero();
    await advanceTo(engine, 15);

    expect(engine.view().proposals.map((p) => [p.id, p.status])).toEqual([
      ['P-1', 'decided'],
      ['P-2', 'withdrawn'],
      ['P-3', 'waiting'],
    ]);
    expect(sendProposal(engine, 'P-2')).toMatchObject({ slots: { daysOverdue: '3' } });
    expect(sendProposal(engine, 'P-3')).toMatchObject({ slots: { daysOverdue: '7' } });
  });
});

describe('a waiting Nudge Proposal', () => {
  it('is unchanged by the passing of days: it names only the Quote, which does not move while it waits', async () => {
    const model = wordingModel(() => ({ subject: 'Ajánlatunk', body: 'Bruttó {grossAmount}, kelte {quoteDate}.' }));
    const { engine, mail } = setup({ model });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const onRaise = sendProposal(engine, 'P-1');

    for (const day of [3, 4]) {
      await advanceTo(engine, day);
      expect(sendProposal(engine, 'P-1')).toEqual(onRaise);
    }
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    expect(mail.sent).toEqual([onRaise.message]);
  });
});
