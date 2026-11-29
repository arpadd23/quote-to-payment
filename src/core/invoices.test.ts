import { describe, expect, it } from 'vitest';
import type { Invoicing } from './index';
import {
  acceptingModel,
  advanceTo,
  customer,
  invoiceFor,
  quote,
  readingModel,
  recordingInvoicing,
  setup,
  winByApproval,
} from './test-fakes';

/** One Invoice of `netAmount` issued on day 0, due on day 8. */
async function oneInvoice(netAmount = 100000) {
  const s = setup({ model: acceptingModel(), invoicing: recordingInvoicing() });
  const invoiceId = await invoiceFor(s.engine, 'Q-1', netAmount);
  const invoice = () => s.engine.view().invoices[0]!;
  return { ...s, invoiceId, invoice };
}

describe('receivePayment', () => {
  it.each([0, -100, 1000.5, Number.NaN, Number.POSITIVE_INFINITY])('refuses an Amount of %d, and records nothing', async (amount) => {
    const { engine, invoiceId } = await oneInvoice();
    const before = engine.ledger();

    await expect(engine.receivePayment(invoiceId, amount)).rejects.toThrow(/positive whole number/);
    expect(engine.ledger()).toEqual(before);
  });

  it('refuses a Payment against an unknown Invoice, and records nothing', async () => {
    const { engine } = await oneInvoice();
    const before = engine.ledger();

    await expect(engine.receivePayment('PK-2026-999', 1000)).rejects.toThrow(/no Invoice PK-2026-999/);
    expect(engine.ledger()).toEqual(before);
  });

  it('a part Payment, then the rest: unpaid, part-paid, paid', async () => {
    // 27% of 1050 is 283.5, which rounds up: gross 1334.
    const { engine, invoiceId, invoice } = await oneInvoice(1050);
    expect(invoice()).toMatchObject({ status: 'unpaid', paidAmount: 0, outstandingAmount: 1334 });

    await advanceTo(engine, 3);
    await engine.receivePayment(invoiceId, 500);
    expect(invoice()).toMatchObject({ status: 'part-paid', paidAmount: 500, outstandingAmount: 834 });
    expect(engine.ledger().at(-1)).toMatchObject({ type: 'payment-received', day: 3, invoiceId, amount: 500 });

    await engine.receivePayment(invoiceId, 834);
    expect(invoice()).toMatchObject({ status: 'paid', paidAmount: 1334, outstandingAmount: 0 });
    // Only the accept the Approver confirmed to win Q-1: paying in full raises nothing.
    expect(engine.view().proposals.map((p) => [p.id, p.kind, p.status])).toEqual([['P-1', 'reply', 'decided']]);
  });

  it('an overpayment marks the Invoice paid and raises one overpayment Proposal for the exact excess', async () => {
    const { engine, invoiceId, invoice } = await oneInvoice(1050);
    await engine.receivePayment(invoiceId, 334);
    await engine.receivePayment(invoiceId, 1100);

    expect(invoice()).toMatchObject({ status: 'paid', paidAmount: 1434, outstandingAmount: 0 });
    expect(engine.view().proposals).toEqual([
      expect.objectContaining({ id: 'P-1', kind: 'reply', status: 'decided' }),
      { id: 'P-2', kind: 'overpayment', invoiceId, excess: 100, raisedOn: 0, status: 'waiting' },
    ]);
  });

  it('a Payment on an Invoice already paid is recorded and raises an overpayment Proposal for the whole Amount', async () => {
    const { engine, invoiceId, invoice } = await oneInvoice(1050);
    await engine.receivePayment(invoiceId, 1334);
    await engine.receivePayment(invoiceId, 1334);

    expect(invoice()).toMatchObject({ status: 'paid', paidAmount: 2668, outstandingAmount: 0 });
    expect(engine.view().proposals).toEqual([
      expect.objectContaining({ id: 'P-1', kind: 'reply', status: 'decided' }),
      expect.objectContaining({ id: 'P-2', kind: 'overpayment', invoiceId, excess: 1334, status: 'waiting' }),
    ]);
  });

  it.each(['refund', 'keep-as-credit'] as const)('an overpayment Decision %s records the choice with the excess and changes nothing else', async (verdict) => {
    const { engine, invoiceId } = await oneInvoice(1050);
    await engine.receivePayment(invoiceId, 1400);
    const before = engine.view();
    const entriesBefore = engine.ledger().length;

    await engine.decide('P-2', { kind: 'overpayment', verdict });

    expect(engine.ledger().slice(entriesBefore)).toMatchObject([
      { type: 'proposal-decided', proposalId: 'P-2', decision: { kind: 'overpayment', verdict } },
      { type: 'overpayment-resolved', invoiceId, verdict, excess: 66 },
    ]);
    const after = engine.view();
    expect(after.invoices).toEqual(before.invoices);
    expect(after.proposals.map((p) => [p.kind, p.status])).toEqual([
      ['reply', 'decided'],
      ['overpayment', 'decided'],
    ]);
    await expect(engine.decide('P-2', { kind: 'overpayment', verdict })).rejects.toThrow(/decided/);
  });
});

describe('completeJob', () => {
  it('issues an Invoice on day D for a Quote won at an agreed net Amount: that Amount, its VAT and gross, due on D plus the payment term', async () => {
    const invoicing = recordingInvoicing();
    const { engine } = setup({ model: readingModel(() => ({ kind: 'counter', asks: 'Kevesebbért?' })), invoicing });
    await engine.sendQuote(quote('Q-1', { netAmount: 150000 }));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Ezer forinttal olcsóbban?');
    await engine.decide('P-1', { kind: 'reply', verdict: 'win', agreedNetAmount: 1001 });
    await advanceTo(engine, 4);
    await engine.completeJob('J-Q-1');

    // 27% of 1001 is 270.27, which rounds down to 270.
    const expected = {
      jobId: 'J-Q-1',
      customer: customer(),
      title: 'Split klíma telepítése',
      netAmount: 1001,
      vatAmount: 270,
      grossAmount: 1271,
      issuedOn: 4,
      dueOn: 12,
    };
    expect(invoicing.requests).toEqual([expected]);
    expect(engine.view().invoices).toEqual([
      {
        id: 'PK-2026-001',
        quoteId: 'Q-1',
        ...expected,
        paidAmount: 0,
        outstandingAmount: 1271,
        status: 'unpaid',
        remindersSent: [],
      },
    ]);
    expect(engine.view().jobs).toEqual([{ id: 'J-Q-1', quoteId: 'Q-1', status: 'done' }]);
    expect(engine.ledger().at(-1)).toMatchObject({ type: 'invoice-issued', day: 4, invoiceId: 'PK-2026-001', grossAmount: 1271, dueOn: 12 });
  });

  it('follows an overridden payment term and VAT percent', async () => {
    const { engine } = setup({ model: acceptingModel(), invoicing: recordingInvoicing(), rules: { paymentTermDays: 15, vatPercent: 5 } });
    await advanceTo(engine, 2);
    await invoiceFor(engine, 'Q-1', 1010);

    // 5% of 1010 is 50.5, which rounds up to 51.
    expect(engine.view().invoices[0]).toMatchObject({ netAmount: 1010, vatAmount: 51, grossAmount: 1061, issuedOn: 2, dueOn: 17 });
  });

  it('refuses an unknown Job and a Job already done, and records nothing', async () => {
    const { engine } = setup({ model: acceptingModel(), invoicing: recordingInvoicing() });
    await invoiceFor(engine, 'Q-1');
    const before = engine.ledger();

    await expect(engine.completeJob('J-Q-9')).rejects.toThrow(/no Job J-Q-9/);
    await expect(engine.completeJob('J-Q-1')).rejects.toThrow(/already done/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().invoices).toHaveLength(1);
  });

  it('fails when the Invoicing port fails, records nothing, and the Job stays open for another try', async () => {
    let up = false;
    const working = recordingInvoicing();
    const invoicing: Invoicing = {
      async issue(request) {
        if (!up) throw new Error('provider down');
        return working.issue(request);
      },
    };
    const { engine } = setup({ model: acceptingModel(), invoicing });
    await engine.sendQuote(quote('Q-1'));
    await winByApproval(engine, 'Q-1');
    const before = engine.ledger();

    await expect(engine.completeJob('J-Q-1')).rejects.toThrow(/provider down/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().jobs[0]?.status).toBe('open');

    up = true;
    await engine.completeJob('J-Q-1');
    expect(engine.view().invoices.map((i) => i.id)).toEqual(['PK-2026-001']);
  });

  it.each([
    ['empty', ['PK-1', '  ']],
    ['already used', ['PK-1', 'PK-1']],
  ])('refuses an invoice number that is %s, and records nothing', async (_label, numbers) => {
    const { engine } = setup({ model: acceptingModel(), invoicing: recordingInvoicing(numbers) });
    await invoiceFor(engine, 'Q-1');
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@pelda.example' }) }));
    await winByApproval(engine, 'Q-2');
    const before = engine.ledger();

    await expect(engine.completeJob('J-Q-2')).rejects.toThrow(/invoice number/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().jobs.map((j) => j.status)).toEqual(['done', 'open']);
  });

  it('refuses a port answer that is not an invoice number at all', async () => {
    const invoicing = { issue: async () => ({ number: 'PK-1' }) } as unknown as Invoicing;
    const { engine } = setup({ model: acceptingModel(), invoicing });
    await engine.sendQuote(quote('Q-1'));
    await winByApproval(engine, 'Q-1');

    await expect(engine.completeJob('J-Q-1')).rejects.toThrow(/invoice number/);
    expect(engine.view().invoices).toEqual([]);
  });
});
