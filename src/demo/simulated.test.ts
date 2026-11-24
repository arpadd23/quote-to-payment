import { describe, expect, it } from 'vitest';
import type { Customer } from '../core/index';
import { simulatedInvoicing, simulatedMail } from './simulated';

const customer: Customer = { id: 'C-1', name: 'Minta Kft.', kind: 'company', email: 'iroda@minta.example' };

function request(jobId: string) {
  return {
    jobId,
    customer,
    title: 'klíma tisztítása',
    netAmount: 10_000,
    vatAmount: 2_700,
    grossAmount: 12_700,
    issuedOn: 3,
    dueOn: 11,
  };
}

describe('simulated Invoicing', () => {
  it('numbers Invoices in sequence within the series', async () => {
    const invoicing = simulatedInvoicing({ prefix: 'HK', year: 2026 });
    expect(await invoicing.issue(request('J-Q-01'))).toEqual({ invoiceNumber: 'HK-2026-0001' });
    expect(await invoicing.issue(request('J-Q-02'))).toEqual({ invoiceNumber: 'HK-2026-0002' });
    expect(await invoicing.issue(request('J-Q-03'))).toEqual({ invoiceNumber: 'HK-2026-0003' });
  });

  it('keeps its count in the object, so two of them start from one each', async () => {
    const first = simulatedInvoicing({ prefix: 'HK', year: 2026 });
    await first.issue(request('J-Q-01'));
    const second = simulatedInvoicing({ prefix: 'HK', year: 2026 });
    expect(await second.issue(request('J-Q-01'))).toEqual({ invoiceNumber: 'HK-2026-0001' });
  });

  it('keeps what it was asked to issue, for a screen that shows the provider side', async () => {
    const invoicing = simulatedInvoicing({ prefix: 'HK', year: 2026 });
    await invoicing.issue(request('J-Q-01'));
    expect(invoicing.issued()).toEqual([{ invoiceNumber: 'HK-2026-0001', ...request('J-Q-01') }]);
  });
});

describe('simulated Mail', () => {
  const message = (key: string) => ({ key, to: 'iroda@minta.example', subject: 'Tárgy', body: 'Szöveg' });

  it('keeps an outbox, oldest first', async () => {
    const mail = simulatedMail();
    await mail.send(message('nudge:Q-01:1'));
    await mail.send(message('reminder:HK-2026-0001:1'));
    expect(mail.outbox().map((m) => m.key)).toEqual(['nudge:Q-01:1', 'reminder:HK-2026-0001:1']);
  });

  it('hands out a copy, so a screen cannot rewrite what was sent', async () => {
    const mail = simulatedMail();
    const sent = message('nudge:Q-01:1');
    await mail.send(sent);
    sent.subject = 'changed by the caller';
    const handedOut = [...mail.outbox()];
    handedOut[0]!.subject = 'changed by the screen';
    expect(mail.outbox()).toEqual([message('nudge:Q-01:1')]);
  });

  it('starts empty, and two of them share nothing', async () => {
    const first = simulatedMail();
    await first.send(message('nudge:Q-01:1'));
    expect(simulatedMail().outbox()).toEqual([]);
  });
});
