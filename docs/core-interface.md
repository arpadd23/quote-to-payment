# Core interface

The contract for `src/core`. Builders implement it; the demo page, the tests and any later real deployment use the core only through it. A builder may change a detail when the code shows the sketch is wrong, and must say so in the slice report with the reason. Terms with a capital letter are in [GLOSSARY.md](../GLOSSARY.md).

The core is one deep module: a handful of commands and three queries in front of the Ledger, the Cadence, the Approval line and the rendering of messages. Nothing outside the core computes an Amount, a due date or whether a message may be sent.

## Ports (what the core needs from outside)

```ts
/** Whole days since the demo's first day. Negative for things that happened before it. */
export type Day = number;
/** Whole forints. Only the core creates or changes one. */
export type Amount = number;
export type Language = 'hu' | 'en';

export type ReplyKind = 'accept' | 'decline' | 'question' | 'counter' | 'unclear';

/** A claim about one Reply. The core acts on `kind` only; `asks` is shown to the Approver. */
export interface Reading {
  kind: ReplyKind;
  asks: string;
}

export type MessagePurpose = 'nudge' | 'reminder';

export interface WordingRequest {
  purpose: MessagePurpose;
  /** 1-based Cadence step. */
  step: number;
  customer: { name: string; kind: 'person' | 'company' };
  jobTitle: string;
  language: Language;
}

/** Text with slots in curly braces, for example `{grossAmount}`. No number of its own. */
export interface Wording {
  subject: string;
  body: string;
}

export interface Model {
  read(input: { replyText: string; quoteTitle: string; language: Language }): Promise<Reading>;
  word(request: WordingRequest): Promise<Wording>;
}

export interface OutgoingMessage {
  /** Deterministic, for example `nudge:Q-12:2`. The same key is never sent twice. */
  key: string;
  to: string;
  subject: string;
  body: string;
}

export interface Mail {
  send(message: OutgoingMessage): Promise<void>;
}

export interface Invoicing {
  issue(request: {
    jobId: string;
    customer: Customer;
    title: string;
    netAmount: Amount;
    vatAmount: Amount;
    grossAmount: Amount;
    issuedOn: Day;
    dueOn: Day;
  }): Promise<{ invoiceNumber: string }>;
}
```

There is no clock port. The Demo day lives in the Ledger and moves only when `advanceDay` is called; a real deployment would call it from a scheduler.

## The engine

```ts
export interface Customer {
  id: string;
  name: string;
  kind: 'person' | 'company';
  email: string;
}

export interface Rules {
  nudgeDays: readonly number[];            // default [2, 5, 10]
  quoteExpiresAfterDays: number;           // default 30
  vatPercent: number;                      // default 27
  paymentTermDays: number;                 // default 8
  reminderDaysPastDue: readonly number[];  // default [3, 7]
  escalateDaysPastDue: number;             // default 14
  cleanApprovalsToPromote: number;         // default 5
}

export type Category = 'nudge-1' | 'nudge-2' | 'nudge-3' | 'reminder-1' | 'reminder-2';

export function createEngine(options: {
  model: Model;
  mail: Mail;
  invoicing: Invoicing;
  language: Language;
  /** Calendar date of Day 0 as YYYY-MM-DD. Used only to print dates in messages. */
  startDate: string;
  /** Closing lines the core puts under every message, for example a name and role. */
  signature: string;
  /** The Demo day a new Ledger starts on. Default 0. Negative to play in history first. */
  firstDay?: Day;
  rules?: Partial<Rules>;
  /** Categories that already go alone when a new Ledger starts. Default: none. */
  alone?: readonly Category[];
  /** Resume from an existing Ledger. The engine's state is a pure function of these. */
  entries?: readonly Entry[];
}): Engine;

export interface Engine {
  // Commands. Each appends Entries; none returns state.
  sendQuote(quote: { id: string; customer: Customer; title: string; netAmount: Amount; sentOn?: Day }): Promise<void>;
  receiveReply(quoteId: string, text: string): Promise<void>;
  completeJob(jobId: string): Promise<void>;
  receivePayment(invoiceId: string, amount: Amount): Promise<void>;
  decide(proposalId: string, decision: Decision): Promise<void>;
  demote(category: Category): Promise<void>;
  /** Moves the Demo day forward by one and does the morning run. */
  advanceDay(): Promise<void>;

  // Queries. All computed from the Ledger.
  ledger(): readonly Entry[];
  view(): View;
  briefing(day: Day): Briefing;
  /** The counts and Tallies of the Entries dated fromDay to toDay inclusive, by the same code as `Briefing.yesterday`; throws for a reversed span, a day that is not whole, or a span outside the Ledger's days. */
  totals(fromDay: Day, toDay: Day): Briefing['yesterday'];
  /** Runs the Wording check on an Approver's edit of a waiting send Proposal, with its Quote's or Invoice's customer name and job title, before it is submitted. Records nothing; throws for an unknown Proposal, one that is not a send Proposal, or one that is no longer waiting (decided or withdrawn). */
  checkEdit(proposalId: string, edited: Wording): { ok: true } | { ok: false; problem: WordingProblem };
  /** The resolved Rules (defaults with the overrides merged in), as a copy, so a screen can name the VAT and the promotion threshold. */
  rules(): Rules;
  /** Net, VAT and gross for a net Amount under the engine's VAT rule, as a win at that agreed net Amount would record them; throws unless it is a positive whole number. Records nothing. */
  previewAmounts(netAmount: Amount): { netAmount: Amount; vatAmount: Amount; grossAmount: Amount };
}
```

`sentOn` lets a Quote be recorded as sent on an earlier day; it must not be later than the current Demo day. Its Entry carries the day the Quote was sent, so Entry days are not always increasing; the sequence number gives the order.

A new Ledger opens with one Entry that records `firstDay` and the Categories that go alone. From then on the state is a function of the Ledger only: on resume, the `firstDay` and `alone` options are ignored.

### Proposals and Decisions

```ts
export type ProposalStatus = 'waiting' | 'decided' | 'withdrawn';

interface ProposalBase {
  id: string;
  raisedOn: Day;
  status: ProposalStatus;
}

export type Proposal = ProposalBase & (
  | {
      kind: 'send';
      purpose: MessagePurpose;
      step: number;
      /** Quote id for a Nudge, Invoice id for a Reminder. */
      about: string;
      wording: Wording;
      /** The Wording with every slot filled, exactly as it would be sent. */
      message: OutgoingMessage;
      /** Why it did not go alone. */
      reason: 'category-asks' | 'wording-rejected';
    }
  | { kind: 'reply'; quoteId: string; replyText: string; reading: Reading }
  | { kind: 'escalate'; invoiceId: string }
  | { kind: 'overpayment'; invoiceId: string; excess: Amount }
  | { kind: 'promote'; category: Category }
);

/** Which ones `decide` accepts depends on the Quote's status when it runs (see "Replies"). */
export type ReplyVerdict = 'win' | 'lose' | 'keep-open' | 'noted';

export type Decision =
  | { kind: 'send'; verdict: 'approve' | 'reject'; edited?: Wording }
  | { kind: 'reply'; verdict: ReplyVerdict; agreedNetAmount?: Amount }
  | { kind: 'escalate'; verdict: 'hand-over' | 'write-off' | 'wait' }
  | { kind: 'overpayment'; verdict: 'refund' | 'keep-as-credit' }
  | { kind: 'promote'; verdict: 'approve' | 'reject' };
```

`decide` rejects a Decision whose `kind` does not match the Proposal, and any Decision on a Proposal that is not waiting.

### View, Briefing, Entry

`View` is a snapshot for a screen. `src/core/types.ts` has the Quote, Reply, Job and Approval-line parts as built in slices 1 and 2. Slices 3 and 4 add:

```ts
export type SlotName = 'grossAmount' | 'outstandingAmount' | 'quoteDate' | 'dueDate' | 'daysOverdue' | 'invoiceNumber';

// On a `send` Proposal, and on the Entry of every sent message, next to `wording` and `message`:
//   slots: the text the core filled into each slot, so a screen can mark what code inserted.
// The `nudge-sent` and `reminder-sent` Entries carry the `wording` the message was filled from
// (the Model's, the standard one, or the Approver's edit), whether it went alone or was approved.
//   reason gains 'send-failed'.

export interface JobView {
  id: string;
  quoteId: string;
  status: 'open' | 'done';
}

export type InvoiceStatus = 'unpaid' | 'part-paid' | 'paid' | 'handed-over' | 'written-off';

export interface InvoiceView {
  /** The invoice number the Invoicing port returned. */
  id: string;
  jobId: string;
  quoteId: string;
  customer: Customer;
  title: string;
  netAmount: Amount;
  vatAmount: Amount;
  grossAmount: Amount;
  issuedOn: Day;
  dueOn: Day;
  paidAmount: Amount;
  outstandingAmount: Amount;
  status: InvoiceStatus;
  /** Reminder steps that actually went out, in order. */
  remindersSent: readonly number[];
}

/** A count and a gross Amount total. */
export interface Tally {
  count: number;
  amount: Amount;
}

/**
 * A Proposal as the view shows it. A reply Proposal also carries the verdicts `decide` accepts
 * for it now, in the order a screen offers them (the one its Reading points to first), and none
 * once it is decided or withdrawn.
 * Computed by the view; neither the Ledger nor any Entry stores them.
 */
export type ProposalView =
  | Exclude<Proposal, { kind: 'reply' }>
  | (Extract<Proposal, { kind: 'reply' }> & { verdicts: readonly ReplyVerdict[] });

export interface View {
  day: Day;
  quotes: readonly QuoteView[];
  jobs: readonly JobView[];
  invoices: readonly InvoiceView[];
  proposals: readonly ProposalView[];
  approvalLine: Readonly<Record<Category, CategoryLine>>;
  /** Where the money stands today, left to right. Gross Amounts. */
  moneyPath: {
    openQuotes: Tally;      // Quotes still open
    jobsInProgress: Tally;  // won, Job not done yet
    invoicesNotDue: Tally;  // issued, outstanding, not past the due day (outstanding Amount)
    invoicesOverdue: Tally; // outstanding and past the due day (outstanding Amount)
    paid: Tally;            // count of Payments and their total since the Ledger opened
  };
}

export interface Briefing {
  /** The morning this Briefing is for. `yesterday` covers Entries dated day - 1. */
  day: Day;
  yesterday: {
    nudgesSent: number;
    remindersSent: number;
    repliesReceived: number;
    quotesSent: Tally;
    quotesWon: Tally;
    quotesLost: number;
    quotesExpired: number;
    invoicesIssued: Tally;
    paymentsReceived: Tally;
  };
  /** The state at the start of `day`, before that day's Replies and Payments. */
  atStartOfDay: {
    outstanding: Tally;
    overdue: Tally;
    waitingProposals: number;
  };
}
```

Every number in the View, the Briefing and `totals` is a sum over Entries; no screen adds Amounts itself. `briefing(day)` works for any day up to the current Demo day, so the page can show earlier mornings.

`Entry` is a discriminated union. Every Entry has a sequence number and the Day it happened. The builder of each slice names the Entry types that slice needs, in the glossary's words (`quote-sent`, `nudge-sent`, `reply-received`, `quote-won`, `invoice-issued`, `payment-received`, `proposal-raised`, `proposal-decided`, and so on).

## Behaviour the interface implies

**The morning run.** `advanceDay` adds one to the Demo day, then in this order: expires Quotes, works out the Nudges due, works out the Reminders due, raises escalations. Replies and Payments arrive through their own commands during the day, after the morning run.

**A due message** is handled the same way for a Nudge and a Reminder:

1. Ask the Model for a Wording. If the Model fails, use the standard Wording that ships with the core for that purpose, step and language.
2. Run the Wording check on the Wording. If it fails, record that in the Ledger, switch to the standard Wording, and treat the message as a Proposal whatever its Category says.
3. Fill the slots. The core fills them from the Ledger and formats them itself: `{grossAmount}`, `{outstandingAmount}`, `{quoteDate}`, `{dueDate}`, `{daysOverdue}`, `{invoiceNumber}`. Which slots a purpose allows and requires is part of the Wording check. Formatting is the core's own code, not `Intl`, so output is identical in every runtime.
4. If the Category is `alone`, send it. Otherwise raise a `send` Proposal.

**A waiting message is always current.** A waiting `send` Proposal holds a Wording, not a finished message. Its `message` and `slots` in the view are filled from the Ledger as it stands at that moment, and approving it sends exactly that. So a Reminder approved two days late says the right number of days and the right outstanding Amount, and no Proposal has to be replaced when a part Payment arrives. A decided Proposal shows the message as it was sent.

**The Wording check.** `checkWording(wording, request)` is the one check every Wording passes, whoever wrote it. Its rules run in this order, and the first one that fails is reported:

1. **The text and the slots it may carry.** The subject and the body must not be empty. Every slot must be one of the six above, written with both braces, and allowed for the purpose:
   - a Nudge allows `{quoteDate}` and `{grossAmount}`;
   - a Reminder allows `{invoiceNumber}`, `{outstandingAmount}`, `{dueDate}`, `{daysOverdue}` and `{grossAmount}`.
2. **The Number guard.** Outside its slots a Wording may not contain a digit, a percent, a currency, a word for a discount or a free service, a spelled-out number, or the name of a weekday or month. Words that appear in the request's customer name or job title are allowed, since the core put them there. It lets these through on purpose:
   - "egy" and "one", in every meaning, also as a number;
   - the articles "a" and "an";
   - ordinals, except most of those that share a stem with their cardinal: "harmadik", "fourth" and "fifth" are rejected; "első", "második", "first", "second" and "third" pass, and so do a few that share the stem, such as "ninth" and "tenth".

   Its known limits (a number said without a number, relative days, number words hidden by typos) are listed in `src/core/number-guard.ts`.
3. **The claims a Wording may not make.** Two word lists, each in Hungarian and English:
   - **Collection words, in a Reminder** (`collection`): late interest, other charges for paying late and the flat recovery cost, legal steps, lawyers, courts, enforcement and debt collection. Version 1 charges no interest and no recovery cost and takes no legal step; handing an Invoice over is the Approver's `escalate` Decision (`hand-over`), not a Reminder's threat.
   - **Earlier-message words, in every Nudge and Reminder** (`earlier-message`): "ismét" and the words built on it, "újra", "újból", "újfent", "megint", "again", "once more", and a word for resending. A word for "earlier" ("korábbi", "előző", "legutóbbi", "previous", "earlier", "prior", "last") counts only near a word for a message (levél, emlékeztető, megkeresés, felszólítás, üzenet; email, reminder, message, letter). Catch-up or a rejected Proposal may have skipped the step before, so no message may say that an earlier one went out. "A korábban küldött árajánlatunk" passes: it says that the Quote was sent, which is true.

   As for the Number guard, words from the customer name or the job title are allowed, and most entries are caught with or without their accents. A false rejection is safe, since the standard Wording then goes out as a Proposal. The lists and every deliberate exclusion are in `src/core/claim-rules.ts`, each with a test.
4. **The slots a Wording must carry.** Each of these must appear at least once, in the subject or the body:
   - a Nudge: `{quoteDate}` and `{grossAmount}`;
   - a Reminder: every slot it allows except `{grossAmount}`.

   So a customer who paid part of an Invoice is always told the outstanding Amount. The core exports this list as `REQUIRED_SLOTS`. The model layer marks the required slots in its prompt from that list and keeps no copy of its own.

A failure is a `WordingProblem`: a code and the text that was found. For `missing-slot`, the text is the first missing slot, in the order listed above, written as it would appear (`{dueDate}`). For a claim made of two words, it is the stretch from the first to the second ("korábbi levelünkben"). `engine.checkEdit(proposalId, edited)` runs the same check for an Approver's edit before it is submitted.

**Once only.** A message's key is built from what it is about, its purpose and its step. Before sending or proposing, the core checks the Ledger for that key. Approving a `send` Proposal sends that message; rejecting it means that step is not sent and not proposed again.

**Catch-up.** If more than one step is due at once, only the latest is handled; earlier unsent steps are skipped for good. A waiting `send` Proposal for an earlier step of the same Quote or Invoice is withdrawn when a later step comes due.

**Stale Proposals.** When a Quote stops being open, or an Invoice is paid, every waiting `send` Proposal about it is withdrawn. `decide` re-checks the state before sending.

**Edits.** The Approver edits the Wording, not the filled message, so an edit cannot change an Amount or a date. An edited Wording goes through the same Wording check, so an edit that drops a required slot or claims an earlier message is refused like one with a number of its own. If it fails, `decide` throws, nothing is recorded and the Proposal keeps waiting.

**Signature and spacing.** The core adds the signature under every message; a Wording never contains it. Inside an Amount the thousands separator and the gap before the currency are non-breaking spaces, so a mail client cannot split a sum across lines.

**Replies.** A Reply stops the Cadence for that Quote for good, even if the Quote stays open, and withdraws its waiting `send` Proposals. The core asks the Model for a Reading, records it and raises a `reply` Proposal, whatever its `kind`, `accept` and `decline` included (ADR 0004, ADR 0005). No Reading wins or loses a Quote: only a `reply` Decision with `win` or `lose` does. If the Model fails or returns something that is not a Reading, the Reading is `unclear`. In a `reply` Decision, `win` wins the Quote and creates a Job, `lose` loses it, `keep-open` leaves it open for a later Reply, and `noted` records that the Approver has seen the Reply and changes no Quote, Job or Amount. `win` with `agreedNetAmount` is the only way a Quote's Amount changes. A Reply about a Quote that is no longer open is recorded and always raises a `reply` Proposal. Which verdicts `decide` accepts depends on the Quote's status at the moment it runs:

| Quote status | Accepted verdicts |
|---|---|
| open | `win` (optionally with `agreedNetAmount`), `lose`, `keep-open` |
| expired | `win` (optionally with `agreedNetAmount`), `noted` |
| won, lost | `noted` |

Any other verdict is refused like a misplaced `agreedNetAmount`: `decide` throws, nothing is recorded and the Proposal keeps waiting. So a Quote that expires while its reply Proposal waits gets the expired verdicts, and the Ledger never says that a won Quote was kept open or a lost one won. In the view, a waiting `reply` Proposal lists these verdicts as `verdicts`, in the order above, except that the verdict its Reading points to comes first when it is among them: `win` for an `accept`, `lose` for a `decline`. So a decline on an open Quote offers `lose`, `win`, `keep-open`, and a decline on an expired Quote keeps `win`, `noted`. A decided or withdrawn one lists none. The page shows exactly those buttons, the first one highlighted, and does not work out the rule itself.

**Expiry and waiting Replies.** When a Quote expires, its waiting `send` Proposals are withdrawn but a waiting `reply` Proposal stays: a customer who wrote and got no Decision must not drop off the Approver's list.

**Invoices.** `completeJob` issues an Invoice through the Invoicing port: the Amounts the Quote was won at, due after the payment term. The Invoice's id is the invoice number the port returns. If the port fails, the command fails and nothing is recorded.

**Reminders.** Due `reminderDaysPastDue` days after the due day while the Invoice has an outstanding Amount and has not been handed over or written off. They follow "A due message", once only and catch-up exactly like Nudges, in the Categories `reminder-1` and `reminder-2`. Their slots: `{outstandingAmount}`, `{grossAmount}`, `{dueDate}`, `{daysOverdue}`, `{invoiceNumber}`. Every slot except `{grossAmount}` is required (see "The Wording check").

**Escalation.** When an Invoice is `escalateDaysPastDue` days past due and still has an outstanding Amount, the core raises one `escalate` Proposal and from then on sends and proposes no Reminder for it. `hand-over` and `write-off` set the Invoice's status; `write-off` records the Amount written off. `wait` leaves the Invoice as it is and nothing more is raised.

**Payments.** A Payment is always recorded. Equal to the outstanding Amount, it marks the Invoice paid. Less leaves the rest outstanding and Reminders name what is left. More marks it paid and raises an `overpayment` Proposal for the excess; so does any Payment on an Invoice that is already paid or written off. When an Invoice is paid, its waiting `send` and `escalate` Proposals are withdrawn. An `overpayment` Decision records what the Approver chose; moving money back is outside the system.

**When the Mail port fails.** In the morning run the failure is recorded, the message becomes a `send` Proposal with reason `send-failed`, and the run carries on with the other messages. In `decide` the command fails, nothing is recorded and the Proposal keeps waiting.

**The Approval line.** Each `send` Decision that approves without edits adds one to its Category's run; an edit or a rejection sets it to zero. When the run reaches `cleanApprovalsToPromote` and the Category still asks, the core raises a `promote` Proposal, once. Approving it makes the Category go alone. Rejecting it sets the run to zero. If the run is broken by an edit or a rejection while a `promote` Proposal waits, that Proposal is withdrawn: the evidence it rested on is gone. `demote` puts a Category back to asking and sets the run to zero.

**No other path to money.** The only commands that can change an Amount, write one off or approve a refund are `decide` and `receivePayment`, and the only one that wins a Quote (and so opens a Job and later an Invoice) is `decide`. Nothing in a Reply's text or a Reading reaches them.
