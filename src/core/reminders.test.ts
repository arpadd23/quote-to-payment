import { describe, expect, it } from 'vitest';
import { createEngine } from './index';
import type { Category, Decision, Engine, EngineOptions, OutgoingMessage } from './index';
import {
  acceptingModel,
  advanceTo,
  customer,
  failingModel,
  flakyMail,
  invoiceFor,
  nb,
  rebuilt,
  recordingInvoicing,
  recordingMail,
  setup,
  signed,
} from './test-fakes';
import { boundedWait, DAY_TURNS } from './test-wait';

const allRemindersAlone: readonly Category[] = ['reminder-1', 'reminder-2'];

/**
 * One Invoice issued on day 0 for Q-1, so due on day 8: Reminders on days 11 and 15,
 * escalation on day 22. The Model reads Replies as accept and words Reminders with digits
 * spelled out, as the default test Model does.
 */
async function invoicedOnDayZero(overrides: Partial<EngineOptions> = {}, netAmount = 100000) {
  const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing(), ...overrides });
  const invoiceId = await invoiceFor(s.engine, 'Q-1', netAmount);
  // The accept was won by the Approver's Decision on P-1, so the Reminders' Proposals start at P-2.
  expect(s.engine.view().proposals.map((p) => [p.id, p.kind, p.status])).toEqual([['P-1', 'reply', 'decided']]);
  const invoice = () => s.engine.view().invoices.find((i) => i.id === invoiceId)!;
  return { ...s, invoiceId, invoice };
}

/** The Proposals after the setup's own: every decided reply Proposal here is a win that made an Invoice. */
function afterTheWins(engine: Engine) {
  return engine.view().proposals.filter((p) => !(p.kind === 'reply' && p.status === 'decided'));
}

function reminderKeysByDay(sentOnDay: Record<number, string[]>, engine: Engine, mail: { sent: OutgoingMessage[] }) {
  return (day: number) =>
    boundedWait({
      waitingFor: `the Demo day to reach ${day}`,
      turns: DAY_TURNS,
      until: () => engine.view().day >= day,
      step: async () => {
        const before = mail.sent.length;
        await engine.advanceDay();
        const sentThatDay = mail.sent.slice(before).map((m) => m.key);
        if (sentThatDay.length > 0) sentOnDay[engine.view().day] = sentThatDay;
      },
    });
}

function waitingAbout(engine: Engine, invoiceId: string) {
  return engine
    .view()
    .proposals.filter((p) => p.status === 'waiting' && ((p.kind === 'send' && p.about === invoiceId) || ('invoiceId' in p && p.invoiceId === invoiceId)));
}

function escalations(engine: Engine) {
  return engine.view().proposals.filter((p) => p.kind === 'escalate');
}

describe('Reminders', () => {
  it('go out on due+3 and due+7 only, and nothing after escalation on due+14, through due+30', async () => {
    const { engine, mail, invoiceId, invoice } = await invoicedOnDayZero({ alone: allRemindersAlone });
    const sentOnDay: Record<number, string[]> = {};
    await reminderKeysByDay(sentOnDay, engine, mail)(38);

    expect(sentOnDay).toEqual({ 11: [`reminder:${invoiceId}:1`], 15: [`reminder:${invoiceId}:2`] });
    expect(invoice().remindersSent).toEqual([1, 2]);
    expect(escalations(engine)).toEqual([{ id: 'P-2', kind: 'escalate', invoiceId, raisedOn: 22, status: 'waiting' }]);
  });

  it('a Category that asks raises a send Proposal about the Invoice with its slots, on the due day', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 10);
    expect(afterTheWins(engine)).toEqual([]);
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(afterTheWins(engine)).toEqual([
      expect.objectContaining({
        kind: 'send',
        purpose: 'reminder',
        step: 1,
        about: invoiceId,
        raisedOn: 11,
        status: 'waiting',
        reason: 'category-asks',
        wording: {
          subject: 'About Split klíma telepítése: invoice {invoiceNumber}, due {dueDate}, {daysOverdue} days overdue',
          body: 'This is the first reminder. Outstanding {outstandingAmount}.',
        },
        slots: { outstandingAmount: nb('1_334_Ft'), invoiceNumber: invoiceId, dueDate: '2026. június 9.', daysOverdue: '3' },
        message: {
          key: `reminder:${invoiceId}:1`,
          to: 'kovacs.peter@pelda.example',
          subject: `About Split klíma telepítése: invoice ${invoiceId}, due 2026. június 9., 3 days overdue`,
          body: signed(nb('This is the first reminder. Outstanding 1_334_Ft.')),
        },
      }),
    ]);
  });

  it('asks the Model with the purpose, the step, the customer, the job title and the language', async () => {
    const requests: unknown[] = [];
    const { engine } = await invoicedOnDayZero({
      language: 'en',
      model: acceptingModel((request) => {
        requests.push(request);
        return { subject: 'S', body: '{outstandingAmount}' };
      }),
    });
    await advanceTo(engine, 15);

    const asked = { customer: { name: 'Kovács Péter', kind: 'person' }, jobTitle: 'Split klíma telepítése', language: 'en' };
    expect(requests).toEqual([
      { purpose: 'reminder', step: 1, ...asked },
      { purpose: 'reminder', step: 2, ...asked },
    ]);
  });

  it('fills every Reminder slot from the Ledger: {daysOverdue} counts whole days past the due day when the message is made', async () => {
    const body = 'No {invoiceNumber}, due {dueDate}, {daysOverdue} days late. Gross {grossAmount}, open {outstandingAmount}.';
    const { engine, mail, invoiceId } = await invoicedOnDayZero({
      model: acceptingModel(() => ({ subject: 'Invoice {invoiceNumber}', body })),
      alone: allRemindersAlone,
    });
    await advanceTo(engine, 15);

    // Day 0 is 2026-06-01, so the due day 8 is 9 June.
    expect(mail.sent.map((m) => [m.subject, m.body])).toEqual([
      [`Invoice ${invoiceId}`, signed(nb(`No ${invoiceId}, due 2026. június 9., 3 days late. Gross 127_000_Ft, open 127_000_Ft.`))],
      [`Invoice ${invoiceId}`, signed(nb(`No ${invoiceId}, due 2026. június 9., 7 days late. Gross 127_000_Ft, open 127_000_Ft.`))],
    ]);
    expect(engine.ledger().filter((e) => e.type === 'reminder-sent').map((e) => (e.type === 'reminder-sent' ? e.slots : {}))).toEqual([
      { invoiceNumber: invoiceId, dueDate: '2026. június 9.', daysOverdue: '3', grossAmount: nb('127_000_Ft'), outstandingAmount: nb('127_000_Ft') },
      { invoiceNumber: invoiceId, dueDate: '2026. június 9.', daysOverdue: '7', grossAmount: nb('127_000_Ft'), outstandingAmount: nb('127_000_Ft') },
    ]);
  });

  it('{daysOverdue} in a Proposal approved later is the day it is sent, not the day it was raised', async () => {
    const { engine, mail } = await invoicedOnDayZero({ model: acceptingModel(() => ({ subject: 'S {invoiceNumber} {dueDate} {outstandingAmount}', body: '{daysOverdue}' })) });
    await advanceTo(engine, 13);
    await engine.decide('P-2', { kind: 'send', verdict: 'approve' });

    expect(mail.sent[0]?.body).toBe(signed('5'));
  });

  it('a Nudge slot in a Reminder fails the guard, and the standard Reminder Wording is proposed instead', async () => {
    const { engine, mail } = await invoicedOnDayZero({
      model: acceptingModel(() => ({ subject: 'S', body: 'Quote of {quoteDate}' })),
      alone: allRemindersAlone,
    });
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(afterTheWins(engine)).toEqual([expect.objectContaining({ kind: 'send', purpose: 'reminder', reason: 'wording-rejected' })]);
    expect(engine.ledger().find((e) => e.type === 'wording-rejected')).toMatchObject({ purpose: 'reminder', problem: { code: 'slot-not-allowed', found: '{quoteDate}' } });
  });

  it('catch-up: a waiting step-1 Proposal is withdrawn when step 2 comes due', async () => {
    const { engine } = await invoicedOnDayZero();
    await advanceTo(engine, 15);

    expect(afterTheWins(engine).map((p) => [p.kind === 'send' && p.step, p.status])).toEqual([
      [1, 'withdrawn'],
      [2, 'waiting'],
    ]);
    expect(engine.ledger().find((e) => e.type === 'proposal-withdrawn')).toMatchObject({ proposalId: 'P-2', reason: 'later-step-due' });
    await expect(engine.decide('P-2', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/withdrawn/);
  });

  it('a rejected Reminder is not proposed again, and the next step still comes due', async () => {
    const { engine, mail } = await invoicedOnDayZero();
    await advanceTo(engine, 11);
    await engine.decide('P-2', { kind: 'send', verdict: 'reject' });
    await advanceTo(engine, 14);
    expect(afterTheWins(engine)).toHaveLength(1);

    await advanceTo(engine, 15);
    expect(afterTheWins(engine).map((p) => [p.kind === 'send' && p.step, p.status])).toEqual([
      [1, 'decided'],
      [2, 'waiting'],
    ]);
    expect(mail.sent).toEqual([]);
  });

  it('a Reminder whose send fails in the morning run becomes a send-failed Proposal and is not tried again', async () => {
    const mail = flakyMail((m) => m.key.startsWith('reminder:'));
    const { engine, invoiceId } = await invoicedOnDayZero({ mail, alone: allRemindersAlone });
    await advanceTo(engine, 14);

    expect(mail.tried.map((m) => m.key)).toEqual([`reminder:${invoiceId}:1`]);
    expect(afterTheWins(engine)).toEqual([expect.objectContaining({ kind: 'send', purpose: 'reminder', reason: 'send-failed' })]);
  });

  it('a Reminder for each of two Invoices, each about its own', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing(), alone: allRemindersAlone });
    const first = await invoiceFor(s.engine, 'Q-1');
    await advanceTo(s.engine, 2);
    const second = await invoiceFor(s.engine, 'Q-2', 50000, customer({ id: 'C-2', email: 'b@pelda.example' }));
    await advanceTo(s.engine, 13);

    expect(s.mail.sent.map((m) => [m.key, m.to])).toEqual([
      [`reminder:${first}:1`, 'kovacs.peter@pelda.example'],
      [`reminder:${second}:1`, 'b@pelda.example'],
    ]);
  });
});

describe('escalation', () => {
  it('raises exactly one escalate Proposal on due+14 and nothing more through due+30, in a Category that asks', async () => {
    const { engine, invoiceId } = await invoicedOnDayZero();
    await advanceTo(engine, 21);
    expect(escalations(engine)).toEqual([]);
    await advanceTo(engine, 22);
    expect(escalations(engine)).toEqual([expect.objectContaining({ invoiceId, raisedOn: 22, status: 'waiting' })]);

    await advanceTo(engine, 38);
    expect(escalations(engine)).toHaveLength(1);
    expect(engine.view().proposals.filter((p) => p.kind === 'send').map((p) => p.raisedOn)).toEqual([11, 15]);
  });

  it('withdraws a waiting Reminder Proposal about the Invoice when it is raised', async () => {
    const { engine, invoiceId } = await invoicedOnDayZero();
    await advanceTo(engine, 22);

    expect(engine.view().proposals.map((p) => [p.id, p.kind, p.status])).toEqual([
      ['P-1', 'reply', 'decided'],
      ['P-2', 'send', 'withdrawn'],
      ['P-3', 'send', 'withdrawn'],
      ['P-4', 'escalate', 'waiting'],
    ]);
    expect(engine.ledger().filter((e) => e.type === 'proposal-withdrawn').map((e) => e.type === 'proposal-withdrawn' && e.reason)).toEqual([
      'later-step-due',
      'escalation-raised',
    ]);
    expect(waitingAbout(engine, invoiceId).map((p) => p.kind)).toEqual(['escalate']);
  });

  it('is raised once through a rebuilt engine, whichever day the rebuild falls on', async () => {
    for (const rebuildOn of [21, 22, 23]) {
      const s = await invoicedOnDayZero({ alone: allRemindersAlone });
      await advanceTo(s.engine, rebuildOn);
      const mail = recordingMail();
      const resumed = createEngine({ ...s.options, mail, entries: s.engine.ledger() });
      expect(resumed.view()).toEqual(s.engine.view());
      await advanceTo(resumed, 38);

      expect(escalations(resumed)).toEqual([expect.objectContaining({ invoiceId: s.invoiceId, raisedOn: 22 })]);
      expect(mail.sent).toEqual([]);
    }
  });

  it('a rebuilt engine, given no alone and no firstDay, has the same view through issue, Reminders, escalation and its Decision', async () => {
    const s = await invoicedOnDayZero({ alone: ['reminder-1'], firstDay: -2 });
    const check = () => expect(rebuilt(s).view()).toEqual(s.engine.view());
    for (const day of [8, 11, 15, 21, 22]) {
      await advanceTo(s.engine, day);
      check();
    }
    await s.engine.decide(escalations(s.engine)[0]!.id, { kind: 'escalate', verdict: 'hand-over' });
    check();
    await advanceTo(s.engine, 40);
    check();
    expect(escalations(rebuilt(s))).toHaveLength(1);
  });

  it.each(['hand-over', 'write-off', 'wait'] as const)('after the verdict %s no Reminder is sent or proposed through due+40', async (verdict) => {
    const { engine, mail, invoiceId, invoice } = await invoicedOnDayZero({ alone: allRemindersAlone }, 1050);
    await advanceTo(engine, 22);
    const sentBefore = mail.sent.length;
    const proposalsBefore = engine.view().proposals.length;
    await engine.decide(escalations(engine)[0]!.id, { kind: 'escalate', verdict });
    await advanceTo(engine, 48);

    expect(mail.sent).toHaveLength(sentBefore);
    expect(engine.view().proposals).toHaveLength(proposalsBefore);
    const expected = {
      'hand-over': { status: 'handed-over', paidAmount: 0, outstandingAmount: 1334 },
      'write-off': { status: 'written-off', paidAmount: 0, outstandingAmount: 0 },
      wait: { status: 'unpaid', paidAmount: 0, outstandingAmount: 1334 },
    }[verdict];
    expect(invoice()).toMatchObject(expected);
    const recorded = engine.ledger().filter((e) => e.type === 'invoice-handed-over' || e.type === 'invoice-written-off');
    expect(recorded).toEqual(
      verdict === 'hand-over'
        ? [expect.objectContaining({ type: 'invoice-handed-over', invoiceId, day: 22 })]
        : verdict === 'write-off'
          ? [expect.objectContaining({ type: 'invoice-written-off', invoiceId, amount: 1334, day: 22 })]
          : [],
    );
  });

  it('write-off after a part Payment writes off what was left, and the Ledger records that Amount', async () => {
    const { engine, invoiceId, invoice } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 22);
    await engine.receivePayment(invoiceId, 334);
    await engine.decide(escalations(engine)[0]!.id, { kind: 'escalate', verdict: 'write-off' });

    expect(invoice()).toMatchObject({ status: 'written-off', paidAmount: 334, outstandingAmount: 0 });
    expect(engine.ledger().at(-1)).toMatchObject({ type: 'invoice-written-off', amount: 1000 });
  });

  it('a Payment on a written-off Invoice is recorded and raises an overpayment Proposal for the whole Amount', async () => {
    const { engine, invoiceId, invoice } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 22);
    await engine.decide(escalations(engine)[0]!.id, { kind: 'escalate', verdict: 'write-off' });
    await engine.receivePayment(invoiceId, 500);

    expect(invoice()).toMatchObject({ status: 'written-off', paidAmount: 500, outstandingAmount: 0 });
    expect(waitingAbout(engine, invoiceId)).toEqual([expect.objectContaining({ kind: 'overpayment', excess: 500 })]);
  });

  it('a handed-over Invoice paid in full is paid', async () => {
    const { engine, invoiceId, invoice } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 22);
    await engine.decide(escalations(engine)[0]!.id, { kind: 'escalate', verdict: 'hand-over' });
    await engine.receivePayment(invoiceId, 1000);
    expect(invoice().status).toBe('handed-over');
    await engine.receivePayment(invoiceId, 334);
    expect(invoice()).toMatchObject({ status: 'paid', outstandingAmount: 0 });
  });

  it('refuses a Decision of the wrong kind on an escalate Proposal, and records nothing', async () => {
    const { engine } = await invoicedOnDayZero();
    await advanceTo(engine, 22);
    const before = engine.ledger();

    await expect(engine.decide(escalations(engine)[0]!.id, { kind: 'overpayment', verdict: 'refund' } as Decision)).rejects.toThrow(/not overpayment/);
    expect(engine.ledger()).toEqual(before);
  });
});

describe('Payments and Reminders', () => {
  it('a part Payment, then the rest: unpaid, part-paid, paid, and the Reminder between them names what is left', async () => {
    const { engine, mail, invoiceId, invoice } = await invoicedOnDayZero({ alone: allRemindersAlone }, 1050);
    await advanceTo(engine, 11);
    expect(invoice().status).toBe('unpaid');
    expect(mail.sent.at(-1)?.body).toContain(nb('Outstanding 1_334_Ft.'));

    await engine.receivePayment(invoiceId, 1000);
    expect(invoice()).toMatchObject({ status: 'part-paid', outstandingAmount: 334 });
    await advanceTo(engine, 15);
    expect(mail.sent.at(-1)).toMatchObject({ key: `reminder:${invoiceId}:2`, body: signed(nb('This is the second reminder. Outstanding 334_Ft.')) });

    await engine.receivePayment(invoiceId, 334);
    expect(invoice()).toMatchObject({ status: 'paid', outstandingAmount: 0, remindersSent: [1, 2] });
  });

  it('a part Payment while a Reminder Proposal waits keeps the same Proposal, which now names what is left', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 11);
    const first = afterTheWins(engine)[0]!;
    await advanceTo(engine, 12);
    await engine.receivePayment(invoiceId, 1000);

    expect(afterTheWins(engine)).toEqual([
      expect.objectContaining({
        id: first.id,
        kind: 'send',
        purpose: 'reminder',
        step: 1,
        about: invoiceId,
        raisedOn: 11,
        status: 'waiting',
        reason: 'category-asks',
        wording: first.kind === 'send' ? first.wording : {},
        slots: { outstandingAmount: nb('334_Ft'), invoiceNumber: invoiceId, dueDate: '2026. június 9.', daysOverdue: '4' },
        message: {
          key: `reminder:${invoiceId}:1`,
          to: 'kovacs.peter@pelda.example',
          subject: `About Split klíma telepítése: invoice ${invoiceId}, due 2026. június 9., 4 days overdue`,
          body: signed(nb('This is the first reminder. Outstanding 334_Ft.')),
        },
      }),
    ]);
    expect(engine.ledger().filter((e) => e.type === 'proposal-withdrawn')).toEqual([]);

    await engine.decide(first.id, { kind: 'send', verdict: 'approve' });
    expect(mail.sent.map((m) => m.body)).toEqual([signed(nb('This is the first reminder. Outstanding 334_Ft.'))]);
    // The step does not come due again, and the run counts it once.
    await advanceTo(engine, 14);
    expect(afterTheWins(engine)).toHaveLength(1);
    expect(engine.view().approvalLine['reminder-1'].cleanRun).toBe(1);
  });

  it("a part Payment leaves a waiting Reminder Proposal waiting, also one raised because the Model's Wording left out the outstanding Amount", async () => {
    // Every other slot a Reminder requires is there, so the outstanding Amount is the one thing the check misses.
    const model = acceptingModel(() => ({ subject: 'S {invoiceNumber}', body: 'Total {grossAmount}, due {dueDate}, {daysOverdue} days late.' }));
    const { engine, invoiceId } = await invoicedOnDayZero({ model }, 1050);
    await advanceTo(engine, 11);
    expect(engine.ledger().find((e) => e.type === 'wording-rejected')).toMatchObject({ problem: { code: 'missing-slot', found: '{outstandingAmount}' } });
    await engine.receivePayment(invoiceId, 1000);

    const proposals = afterTheWins(engine);
    expect(proposals.map((p) => p.status)).toEqual(['waiting']);
    expect(proposals[0]).toMatchObject({ kind: 'send', reason: 'wording-rejected' });
    expect(proposals[0]?.kind === 'send' && proposals[0].message.body).toContain(nb('Még fizetendő: 334_Ft'));
  });

  it('an edited Reminder is filled with the outstanding Amount and days overdue of the day it is sent', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 11);
    await engine.receivePayment(invoiceId, 1000);
    await advanceTo(engine, 13);
    const waiting = engine.view().proposals.find((p) => p.status === 'waiting')!;
    await engine.decide(waiting.id, { kind: 'send', verdict: 'approve', edited: { subject: 'S {invoiceNumber} {dueDate}', body: '{outstandingAmount}, {daysOverdue}' } });

    expect(mail.sent[0]?.body).toBe(signed(nb('334_Ft, 5')));
    expect(engine.ledger().find((e) => e.type === 'reminder-sent')).toMatchObject({ slots: { outstandingAmount: nb('334_Ft'), daysOverdue: '5' } });
  });
});

describe('never-event 2 for Invoices: nothing is sent or proposed about a paid Invoice', () => {
  it.each([
    ['in one Payment', [1334]],
    ['in two Payments', [1000, 334]],
    ['with an overpayment', [2000]],
  ])('paid %s: waiting send and escalate Proposals are withdrawn, approving one is an error and sends nothing, and nothing follows through due+40', async (_label, payments) => {
    for (const payOn of [12, 22]) {
      const { engine, mail, invoiceId, invoice } = await invoicedOnDayZero({}, 1050);
      await advanceTo(engine, payOn);
      const waitingBefore = waitingAbout(engine, invoiceId);
      expect(waitingBefore.map((p) => p.kind)).toEqual([payOn === 12 ? 'send' : 'escalate']);

      for (const amount of payments) await engine.receivePayment(invoiceId, amount);
      expect(invoice().status).toBe('paid');
      for (const proposal of waitingBefore) {
        expect(engine.view().proposals.find((p) => p.id === proposal.id)?.status).toBe('withdrawn');
        const decision: Decision = proposal.kind === 'send' ? { kind: 'send', verdict: 'approve' } : { kind: 'escalate', verdict: 'write-off' };
        await expect(engine.decide(proposal.id, decision)).rejects.toThrow(/withdrawn/);
      }
      expect(engine.ledger().filter((e) => e.type === 'proposal-withdrawn').at(-1)).toMatchObject({ reason: 'invoice-paid' });

      const proposalsBefore = engine.view().proposals.length;
      await advanceTo(engine, 48);
      expect(mail.sent).toEqual([]);
      expect(engine.view().proposals).toHaveLength(proposalsBefore);
      expect(invoice()).toMatchObject({ status: 'paid', outstandingAmount: 0, remindersSent: [] });
    }
  });

  it('a Category that goes alone sends nothing about an Invoice paid before its Reminder was due', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero({ alone: allRemindersAlone });
    await advanceTo(engine, 9);
    await engine.receivePayment(invoiceId, 127000);
    await advanceTo(engine, 48);

    expect(mail.sent).toEqual([]);
    expect(afterTheWins(engine)).toEqual([]);
  });

  it('an overpayment Proposal about a paid Invoice stays waiting: that money is still the Approver call', async () => {
    const { engine, invoiceId } = await invoicedOnDayZero({}, 1050);
    await advanceTo(engine, 12);
    await engine.receivePayment(invoiceId, 2000);

    expect(waitingAbout(engine, invoiceId)).toEqual([expect.objectContaining({ kind: 'overpayment', excess: 666 })]);
  });
});

describe('never-event 3 for Reminders: the outstanding Amount in a sent Reminder is the Ledger', () => {
  // Gross = net + 27% VAT rounded half up, worked out by hand; the part Payment leaves `left`.
  const cases: [net: number, gross: string, part: number, left: string, leftForints: number][] = [
    [100000, '127_000_Ft', 27000, '100_000_Ft', 100000],
    [1050, '1_334_Ft', 1, '1_333_Ft', 1333],
    [37, '47_Ft', 46, '1_Ft', 1],
    [999999, '1_269_999_Ft', 270000, '999_999_Ft', 999999],
    [787402, '1_000_001_Ft', 2, '999_999_Ft', 999999], // VAT 212598.54 rounds up; no net gives exactly a million
  ];

  it.each(cases)('net %i: step one prints %s, and after a part Payment of %i step two prints %s', async (net, gross, part, left, leftForints) => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero({ alone: allRemindersAlone }, net);
    await advanceTo(engine, 11);
    await engine.receivePayment(invoiceId, part);
    await advanceTo(engine, 15);

    const printed = mail.sent.map((m) => m.body);
    expect(printed).toEqual([
      signed(nb(`This is the first reminder. Outstanding ${gross}.`)),
      signed(nb(`This is the second reminder. Outstanding ${left}.`)),
    ]);
    const ledgerOutstanding = engine.view().invoices[0]!.outstandingAmount;
    expect(ledgerOutstanding).toBe(leftForints);
    const grossInLedger = engine.ledger().find((e) => e.type === 'invoice-issued');
    expect(Number(gross.replace('_Ft', '').replaceAll('_', ''))).toBe(grossInLedger?.type === 'invoice-issued' ? grossInLedger.grossAmount : NaN);
    const paid = engine.ledger().flatMap((e) => (e.type === 'payment-received' ? [e.amount] : []));
    expect(Number(left.replace('_Ft', '').replaceAll('_', ''))).toBe((grossInLedger?.type === 'invoice-issued' ? grossInLedger.grossAmount : 0) - paid.reduce((a, b) => a + b, 0));
  });

  it('the standard Wording prints the outstanding Amount next to the gross after a part Payment, in a Proposal that is then sent', async () => {
    const acceptsButCannotWord = { read: acceptingModel().read, word: failingModel().word };
    const { engine, mail, invoiceId } = await invoicedOnDayZero({ model: acceptsButCannotWord }, 999999);
    await advanceTo(engine, 11);
    await engine.receivePayment(invoiceId, 269999);
    const waiting = engine.view().proposals.find((p) => p.status === 'waiting')!;
    await engine.decide(waiting.id, { kind: 'send', verdict: 'approve' });

    expect(mail.sent[0]?.body).toContain(nb('Bruttó összeg: 1_269_999_Ft'));
    expect(mail.sent[0]?.body).toContain(nb('Még fizetendő: 1_000_000_Ft'));
  });
});

describe('Promotion for Reminders', () => {
  it('works for reminder-1 as for nudge-1: a run of clean approvals raises one promote Proposal, and approving it makes step one go alone', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing(), rules: { cleanApprovalsToPromote: 3 } });
    const { engine, mail } = s;
    const ids: string[] = [];
    for (let i = 1; i <= 4; i++) ids.push(await invoiceFor(engine, `Q-${i}`, 100000, customer({ id: `C-${i}`, email: `c${i}@pelda.example` })));
    await advanceTo(engine, 11);
    const stepOne = engine.view().proposals.filter((p) => p.kind === 'send' && p.purpose === 'reminder' && p.step === 1);
    expect(stepOne).toHaveLength(4);

    await engine.decide(stepOne[0]!.id, { kind: 'send', verdict: 'approve' });
    await engine.decide(stepOne[1]!.id, { kind: 'send', verdict: 'approve' });
    expect(engine.view().proposals.filter((p) => p.kind === 'promote')).toEqual([]);
    const before = engine.ledger().length;
    await engine.decide(stepOne[2]!.id, { kind: 'send', verdict: 'approve' });
    expect(engine.ledger().slice(before).map((e) => e.type)).toEqual(['proposal-decided', 'reminder-sent', 'proposal-raised']);
    const promote = engine.view().proposals.find((p) => p.kind === 'promote')!;
    expect(promote).toMatchObject({ kind: 'promote', category: 'reminder-1', status: 'waiting', raisedOn: 11 });
    expect(engine.view().approvalLine['reminder-1']).toEqual({ mode: 'ask', cleanRun: 3 });
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 0 });

    await engine.decide(promote.id, { kind: 'promote', verdict: 'approve' });
    expect(engine.view().approvalLine['reminder-1'].mode).toBe('alone');
    expect(engine.view().approvalLine['reminder-2'].mode).toBe('ask');

    const sentBefore = mail.sent.length;
    const later = await invoiceFor(engine, 'Q-9', 100000, customer({ id: 'C-9', email: 'c9@pelda.example' }));
    await advanceTo(engine, 22);
    expect(mail.sent.slice(sentBefore).map((m) => m.key)).toEqual([`reminder:${later}:1`]);
    expect(ids).toHaveLength(4);
  });

  it('an edit while the reminder-1 promote Proposal waits withdraws it', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing(), rules: { cleanApprovalsToPromote: 1 } });
    await invoiceFor(s.engine, 'Q-1');
    await invoiceFor(s.engine, 'Q-2', 100000, customer({ id: 'C-2', email: 'b@pelda.example' }));
    await advanceTo(s.engine, 11);
    const [a, b] = afterTheWins(s.engine);
    await s.engine.decide(a!.id, { kind: 'send', verdict: 'approve' });
    await s.engine.decide(b!.id, { kind: 'send', verdict: 'approve', edited: { subject: 'S {invoiceNumber} {dueDate} {daysOverdue}', body: '{outstandingAmount}' } });

    expect(s.engine.view().proposals.filter((p) => p.kind === 'promote').map((p) => p.status)).toEqual(['withdrawn']);
  });

  it('demote puts reminder-1 back to asking', async () => {
    const { engine, mail } = await invoicedOnDayZero({ alone: ['reminder-1'] });
    await engine.demote('reminder-1');
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(afterTheWins(engine)).toEqual([expect.objectContaining({ kind: 'send', purpose: 'reminder', step: 1 })]);
  });
});

describe('never-event 1 for Reminders: no step is sent twice', () => {
  it('even when the engine is rebuilt from its Ledger mid-way, on every day from issue to due+30', async () => {
    for (let rebuildOn = 0; rebuildOn <= 38; rebuildOn += 1) {
      const first = await invoicedOnDayZero({ alone: ['reminder-2'] });
      await advanceTo(first.engine, rebuildOn);
      const mail = recordingMail();
      const resumed = createEngine({ ...first.options, mail, entries: first.engine.ledger() });
      await advanceTo(resumed, 38);

      const sent = [...first.mail.sent, ...mail.sent].map((m) => m.key);
      const proposed = resumed.view().proposals.flatMap((p) => (p.kind === 'send' ? [p.message.key] : []));
      expect([...sent, ...proposed].sort(), `rebuilt on day ${rebuildOn}`).toEqual([`reminder:${first.invoiceId}:1`, `reminder:${first.invoiceId}:2`]);
      expect(sent, `rebuilt on day ${rebuildOn}`).toEqual([`reminder:${first.invoiceId}:2`]);
    }
  });

  it('approving a Reminder Proposal twice sends it once', async () => {
    const { engine, mail } = await invoicedOnDayZero();
    await advanceTo(engine, 11);
    await engine.decide('P-2', { kind: 'send', verdict: 'approve' });

    await expect(engine.decide('P-2', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/decided/);
    expect(mail.sent).toHaveLength(1);
    await advanceTo(engine, 14);
    expect(mail.sent).toHaveLength(1);
  });

  it('overlapping morning runs still handle each Reminder step once', async () => {
    const { engine, mail, invoiceId } = await invoicedOnDayZero({ alone: allRemindersAlone });
    await advanceTo(engine, 10);
    await Promise.all([engine.advanceDay(), engine.advanceDay(), engine.advanceDay()]);

    expect(mail.sent.map((m) => m.key)).toEqual([`reminder:${invoiceId}:1`]);
  });
});

describe('the standard Reminder Wordings', () => {
  const people = [customer({ name: 'Szabó Éva', kind: 'person' }), customer({ name: 'Északi Hűtés Kft.', kind: 'company' })];

  for (const language of ['hu', 'en'] as const) {
    for (const person of people) {
      it(`${language}, ${person.kind}: steps one and two show the invoice number, the outstanding Amount, the due date and the days overdue, with no number of their own`, async () => {
        const s = setup({ model: failingModel(), invoicing: recordingInvoicing(), language });
        await s.engine.sendQuote({ id: 'Q-1', customer: person, title: 'Hőszivattyú beépítése', netAmount: 1050 });
        // The failing Model reads the Reply as unclear, so the Quote is won by Decision.
        await s.engine.receiveReply('Q-1', 'Elfogadjuk.');
        await s.engine.decide('P-1', { kind: 'reply', verdict: 'win' });
        await s.engine.completeJob('J-Q-1');
        await s.engine.receivePayment('PK-2026-001', 334);
        await advanceTo(s.engine, 15);

        const proposals = s.engine.view().proposals.flatMap((p) => (p.kind === 'send' ? [p] : []));
        expect(proposals.map((p) => p.step)).toEqual([1, 2]);
        expect(new Set(proposals.map((p) => p.wording.subject)).size).toBe(2);
        for (const proposal of proposals) {
          const { wording, message } = proposal;
          expect(`${wording.subject} ${wording.body}`).not.toMatch(/[0-9]/);
          expect(message.subject).toMatch(/PK-2026-001 – Hőszivattyú beépítése$/);
          expect(message.body).toContain(person.name);
          expect(message.body).toContain('PK-2026-001');
          expect(message.body).toContain(nb(language === 'hu' ? 'Még fizetendő: 1_000_Ft' : 'Amount outstanding: HUF_1,000'));
          expect(message.body).toContain(nb(language === 'hu' ? 'Bruttó összeg: 1_334_Ft' : 'Gross amount: HUF_1,334'));
          expect(message.body).toContain(language === 'hu' ? 'Fizetési határidő: 2026. június 9.' : 'Due date: 9 June 2026');
          expect(message.body).toContain(
            proposal.step === 1
              ? language === 'hu' ? 'határideje 3 napja lejárt' : 'Days overdue: 3'
              : language === 'hu' ? 'határideje 7 napja lejárt' : 'Days overdue: 7',
          );
          expect(message.body).not.toMatch(/[{}]/);
          expect(message.body).not.toMatch(/kamat|késedelmi|behajtás|ügyvéd|bíróság|interest|fee|legal|court|collection/i);
        }
      });
    }
  }
});
