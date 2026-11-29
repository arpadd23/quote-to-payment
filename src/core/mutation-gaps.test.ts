// Tests added by the mutation audit of 2026-11-26. Each one was written against a deliberate
// break in the code that guards a rule, a break the suite before it let through (the
// mutation "survived"). Each fails with that break in place and passes on the real code.
//
// Several guards here are second lines of defence: a Decision re-checks what the morning run
// or a closing command already made sure of (a closed Quote withdraws its send Proposals, a
// full Payment withdraws its Reminders). The first line hides the second from every ordinary
// run, so these tests reach it the way the engine does take outside input: a Ledger to
// resume from, here one that lacks the withdrawal a correct engine would have written.

import { describe, expect, it } from 'vitest';
import { createEngine } from './index';
import type { Entry, Proposal } from './index';
import { acceptingModel, advanceTo, customer, invoiceFor, quote, readsAs, recordingInvoicing, recordingMail, setup } from './test-fakes';
import type { Setup } from './test-fakes';

type SendProposal = Extract<Proposal, { kind: 'send' }>;

/** The Ledger without the Entries `drop` picks, renumbered one after another. */
function without(entries: readonly Entry[], drop: (entry: Entry) => boolean): Entry[] {
  return entries.filter((entry) => !drop(entry)).map((entry, index) => ({ ...entry, seq: index + 1 }));
}

function withdrawnFor(reason: string): (entry: Entry) => boolean {
  return (entry) => entry.type === 'proposal-withdrawn' && entry.reason === reason;
}

/** An engine resumed from `entries` with the options of `s` and a fresh Mail port. */
function resumedFrom(s: Setup, entries: readonly Entry[]) {
  const mail = recordingMail();
  const engine = createEngine({ ...s.options, mail, entries });
  return { engine, mail };
}

function waitingSend(proposals: readonly Proposal[], id: string): SendProposal {
  const found = proposals.find((p) => p.id === id);
  if (found?.kind !== 'send' || found.status !== 'waiting') throw new Error(`no waiting send Proposal ${id}`);
  return found;
}

describe('never-event 1: a send Decision re-checks that the key was never sent', () => {
  it('a waiting Proposal whose key the Ledger already records as sent is refused, and nothing goes out', async () => {
    const s = setup();
    await s.engine.sendQuote(quote('Q-1'));
    await advanceTo(s.engine, 2);
    const p1 = waitingSend(s.engine.view().proposals, 'P-1');
    const ledger = s.engine.ledger();
    // The same step recorded as sent beside the waiting Proposal, as a second writer could leave it.
    const sentAlready = {
      type: 'nudge-sent',
      day: 2,
      quoteId: 'Q-1',
      step: 1,
      wording: p1.wording,
      message: p1.message,
      slots: p1.slots,
      seq: ledger.length + 1,
    } as Entry;
    const { engine, mail } = resumedFrom(s, [...ledger, sentAlready]);

    await expect(engine.decide('P-1', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/already sent/);
    expect(mail.sent).toEqual([]);
    expect(engine.ledger()).toHaveLength(ledger.length + 1);
  });
});

describe('the Approval line at its default: five clean approvals propose promotion', () => {
  // The default count was guarded only by the test that lists the default Rules; every
  // behavioural Promotion test overrides it. This one runs on the default.
  it('four clean approvals in nudge-1 raise nothing, the fifth raises one promote Proposal, and nudge-1 still asks', async () => {
    const { engine } = setup();
    for (let i = 1; i <= 5; i++) {
      await engine.sendQuote(quote(`Q-${i}`, { customer: customer({ id: `C-${i}`, email: `c${i}@pelda.example` }) }));
    }
    await advanceTo(engine, 2);
    const steps = engine.view().proposals.map((p) => p.id);
    expect(steps).toHaveLength(5);
    const promotes = () => engine.view().proposals.filter((p) => p.kind === 'promote');

    for (const id of steps.slice(0, 4)) await engine.decide(id, { kind: 'send', verdict: 'approve' });
    expect(promotes()).toEqual([]);
    await engine.decide(steps[4]!, { kind: 'send', verdict: 'approve' });
    expect(promotes()).toEqual([expect.objectContaining({ kind: 'promote', category: 'nudge-1', status: 'waiting' })]);
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 5 });
  });
});

describe('VAT is rounded half up to a whole forint in exact arithmetic, for any whole percent', () => {
  // At 27% no half forint lands on the wrong side through floating point (checked up to a
  // net of 100 000 000), so the default rule alone cannot tell integer arithmetic from
  // Math.round(net * 0.27). Other whole percents the Rules accept can: 50 * 0.29 is
  // 14.499999999999998 in floating point, and 25 * 0.58 is 14.499999999999998 too.
  it.each([
    [29, 50, 15],
    [57, 50, 29],
    [58, 25, 15],
    [47, 2150, 1011],
  ])('at %i percent VAT, a net of %i carries a VAT of %i (an exact half forint, rounded up)', (vatPercent, netAmount, vatAmount) => {
    const { engine } = setup({ rules: { vatPercent } });
    expect(engine.previewAmounts(netAmount)).toEqual({ netAmount, vatAmount, grossAmount: netAmount + vatAmount });
  });
});

describe('escalation at 14 days past due: nothing more is sent by itself', () => {
  it('when days were skipped up to the escalation day, the unhandled second Reminder is not sent: only escalation is raised', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing(), alone: ['reminder-1', 'reminder-2'] });
    const invoiceId = await invoiceFor(s.engine, 'Q-1'); // issued day 0, due day 8
    await advanceTo(s.engine, 11); // the first Reminder goes out alone on due+3
    expect(s.mail.sent.map((m) => m.key)).toEqual([`reminder:${invoiceId}:1`]);
    const ledger = s.engine.ledger();
    // The Ledger jumps from due+3 to due+13: the morning of due+7 never ran.
    const skipped = { type: 'day-started', day: 21, seq: ledger.length + 1 } as Entry;
    const { engine, mail } = resumedFrom(s, [...ledger, skipped]);

    await engine.advanceDay(); // due+14
    expect(mail.sent).toEqual([]);
    expect(engine.view().proposals.filter((p) => p.status === 'waiting')).toEqual([
      expect.objectContaining({ kind: 'escalate', invoiceId, raisedOn: 22 }),
    ]);
    await advanceTo(engine, 40);
    expect(mail.sent).toEqual([]);
  });
});

describe('never-event 2: a send Decision re-checks the Quote or Invoice it is about', () => {
  it('a Nudge Proposal still waiting about an expired Quote is refused, and nothing goes out', async () => {
    const s = setup();
    // Sent nine days before day 0: on day 1 only step three is due, and on day 21 the Quote expires.
    await s.engine.sendQuote(quote('Q-1', { sentOn: -9 }));
    await advanceTo(s.engine, 21);
    expect(s.engine.view().quotes[0]?.status).toBe('expired');
    const { engine, mail } = resumedFrom(s, without(s.engine.ledger(), withdrawnFor('quote-closed')));
    expect(waitingSend(engine.view().proposals, 'P-1').step).toBe(3);

    await expect(engine.decide('P-1', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/no longer open/);
    expect(mail.sent).toEqual([]);
  });

  it('a Reminder Proposal still waiting about an Invoice paid in full is refused, and nothing goes out', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing() });
    const invoiceId = await invoiceFor(s.engine, 'Q-1');
    await advanceTo(s.engine, 11);
    const reminder = s.engine.view().proposals.find((p) => p.kind === 'send' && p.purpose === 'reminder')!;
    await s.engine.receivePayment(invoiceId, 127000);
    expect(s.engine.view().invoices[0]?.status).toBe('paid');
    const { engine, mail } = resumedFrom(s, without(s.engine.ledger(), withdrawnFor('invoice-paid')));
    expect(waitingSend(engine.view().proposals, reminder.id).purpose).toBe('reminder');

    await expect(engine.decide(reminder.id, { kind: 'send', verdict: 'approve' })).rejects.toThrow(/may no longer be reminded/);
    expect(mail.sent).toEqual([]);
  });

  it('never-event 5: an escalate Proposal still waiting about an Invoice paid in full cannot write anything off', async () => {
    const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing() });
    const invoiceId = await invoiceFor(s.engine, 'Q-1');
    await advanceTo(s.engine, 22); // due+14: escalation raised
    const escalate = s.engine.view().proposals.find((p) => p.kind === 'escalate' && p.status === 'waiting')!;
    await s.engine.receivePayment(invoiceId, 127000);
    const { engine } = resumedFrom(s, without(s.engine.ledger(), withdrawnFor('invoice-paid')));
    expect(engine.view().proposals.find((p) => p.id === escalate.id)?.status).toBe('waiting');
    const before = engine.ledger().length;

    for (const verdict of ['write-off', 'hand-over'] as const) {
      await expect(engine.decide(escalate.id, { kind: 'escalate', verdict })).rejects.toThrow(/nothing outstanding/);
    }
    expect(engine.ledger()).toHaveLength(before);
    expect(engine.view().invoices[0]).toMatchObject({ status: 'paid', paidAmount: 127000, outstandingAmount: 0 });
  });

  it('a Nudge Proposal still waiting about a Quote that has a Reply is refused, and nothing goes out', async () => {
    const s = setup({ model: readsAs('question') });
    await s.engine.sendQuote(quote('Q-1'));
    await advanceTo(s.engine, 2);
    await s.engine.receiveReply('Q-1', 'Mikor tudnának jönni?');
    const { engine, mail } = resumedFrom(s, without(s.engine.ledger(), withdrawnFor('reply-received')));
    expect(waitingSend(engine.view().proposals, 'P-1').about).toBe('Q-1');

    await expect(engine.decide('P-1', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/Reply/);
    expect(mail.sent).toEqual([]);
  });
});
