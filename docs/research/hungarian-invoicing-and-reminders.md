# Research: Hungarian invoicing APIs and payment-reminder rules

Gathered on 2026-11-24 by a research agent from the vendors' own documentation and the official consolidated law texts. The brain has not re-checked the sources. Anything under "Not verified" must be confirmed before code depends on it. This is input for choosing the first real invoicing adapter and for a later late-interest slice; version 1 builds neither.

## Invoicing APIs

| | Számlázz.hu (Számla Agent) | Billingo (API v3, spec 3.0.14) |
|---|---|---|
| Test environment | Free test mode on a fresh account that is not connected to the tax authority; test documents; ending test mode deletes them. Must be switched on before any invoice exists. [source](https://tudastar.szamlazz.hu/en/gyik/how-do-i-establish-a-test-connection-with-invoice-agent) | "Developer test profile" chosen when creating a business; documents carry a TEST label; cannot be switched to live. [source](https://support.billingo.hu/content/96338065) |
| Authentication | Agent key in the XML request. Every key has the same permissions; no read-only key. [source](https://docs.szamlazz.hu/agent/basics/authentication) | `X-API-KEY` header. A key is read-only or read/write. [source](https://support.billingo.hu/content/446136358) |
| Create invoice | Yes, XML POST. | Yes, `POST /documents`. |
| Register a payment | Yes. [source](https://docs.szamlazz.hu/agent/credit_entry/request) | Yes, `/documents/{id}/payments`. |
| Learn that an invoice was paid | Webhook (IPN): unsigned form POST with cumulative paid totals, retried when there is no response. [source](https://docs.szamlazz.hu/agent/credit_entry/other) | No webhooks in the spec; poll. |
| List unpaid invoices | Not found in the Agent docs. | `GET /documents` filtered by `payment_status`. No due-date filter. |
| Online payment | Card payment only on the two higher plans. [source](https://www.szamlazz.hu/arak/) | Per-document `online_payment` setting. |
| Built-in reminders | Automatic payment-demand email N days after the due date on paid plans. [source](https://tudastar.szamlazz.hu/gyik/automatikus-fizetesi-felszolitas) | On all plans, several send times around the due date, editable templates; a formal payment demand only on the Business plan. [source](https://support.billingo.hu/content/927498292) |
| API pricing | Agent billed separately by document volume, from 2,690 HUF + VAT per month. [source](https://www.szamlazz.hu/egyedi-megoldasok/szamla-agent/) | Creating invoices through the API needs a paid add-on from 1,999 HUF + VAT per month. [source](https://www.billingo.hu/arak) |
| Rate limits | None stated. | Per-minute limit signalled by headers and HTTP 429; no number given. |

Both products already send their own payment reminders. What this project adds on top is the Approval line, the Ledger and the Briefing, not the reminder email itself. The README has to be honest about that.

The agent's reading: Számlázz.hu gives the cleaner proof that test invoices are not legally real and has a paid-notification webhook; Billingo has read-only keys and can list unpaid invoices but has no webhooks.

## Payment-reminder rules

Read from the consolidated texts on njt.jog.gov.hu.

- **Late interest in general (Civil Code 6:48):** the central bank base rate in force on the first day of the calendar half-year affected by the delay, for that whole half-year. [source](https://njt.jog.gov.hu/jogszabaly/2013-5-00-00)
- **Between businesses (Civil Code 6:155):** the same base rate plus 8 percentage points.
- **Base rate** on 2026-07-01 was 6.00%, so for the second half of 2026 late interest is 6.00% in general and 14.00% between businesses. [source](https://www.mnb.hu/Jegybanki_alapkamat_alakulasa)
- **Flat recovery cost (Act IX of 2016, section 3):** 40 EUR between businesses, converted at the central bank mid rate of the first day of the delay; must be claimed within one year; falls due on the payment date if the debtor pays voluntarily, otherwise on the first demand; not owed if the debtor excuses the delay. [source](https://njt.jog.gov.hu/jogszabaly/2016-9-00-00)
- **Consumers** owe only the general rate and no flat cost.
- **Default payment deadline (Civil Code 6:130):** 30 days from receipt of the invoice or payment demand when the contract states none. Between businesses a term over 60 days is presumed unfair.
- **A formal demand matters legally in two places:** it starts the 30-day clock when no deadline was agreed, and it fixes when the flat cost falls due. Neither a friendly reminder nor a demand interrupts the five-year limitation period.

## Not verified

- Whether invoices in a Billingo test profile are kept away from the tax authority, and whether the API add-on is needed inside a test profile.
- Rate-limit numbers for either service; Billingo webhooks beyond the 3.0.14 spec.
- Whether the Számla Agent can list unpaid invoices or create payment links, and whether its automatic notices cover invoices created through the Agent.
- The base rate on 2027-01-01, which sets the rate for the first half of 2027.
- The GDPR legal basis for reminder emails (contract or legitimate interest is the usual view; the text was not opened).
- Any Hungarian rule on how often reminders may be sent or what a payment demand must contain: none was found.
- The exact wording of the consumer-protection exception that allows contacting a consumer about a contractual obligation (Act XLVII of 2008, annex point 26).
