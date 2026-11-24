// The demo's stand-ins for the invoicing provider and the mail server. Version 1 ships no
// real adapter (docs/BRIEF.md), so these are what the engine talks to on the demo page.
// Each keeps its state inside the object it returns: a restarted demo gets fresh numbers
// and an empty outbox simply by building new ones.

import type { Invoicing, Mail, OutgoingMessage } from '../core/index';

type IssueRequest = Parameters<Invoicing['issue']>[0];

export interface IssuedInvoice extends IssueRequest {
  invoiceNumber: string;
}

export interface SimulatedInvoicing extends Invoicing {
  /** What the provider was asked to issue, oldest first, with the number it gave each. */
  issued(): readonly IssuedInvoice[];
}

/**
 * Numbers Invoices the way a Hungarian provider shows them: a series prefix, the year and
 * a gapless running number (HK-2026-0001). Hungarian law wants invoice numbers unbroken
 * within a series, so the count only ever goes up by one.
 */
export function simulatedInvoicing(series: { prefix: string; year: number }): SimulatedInvoicing {
  const issued: IssuedInvoice[] = [];
  return {
    async issue(request) {
      const invoiceNumber = `${series.prefix}-${series.year}-${String(issued.length + 1).padStart(4, '0')}`;
      issued.push(structuredClone({ invoiceNumber, ...request }));
      return { invoiceNumber };
    },
    issued: () => issued.map((invoice) => structuredClone(invoice)),
  };
}

export interface SimulatedMail extends Mail {
  /** Every message handed over, oldest first. */
  outbox(): readonly OutgoingMessage[];
}

/** A mail server that delivers everything and keeps a copy, so the page can show what went out. */
export function simulatedMail(): SimulatedMail {
  const sent: OutgoingMessage[] = [];
  return {
    async send(message) {
      // Copied on the way in: the caller keeps its object, the outbox keeps what was sent.
      sent.push({ ...message });
    },
    outbox: () => sent.map((message) => ({ ...message })),
  };
}
