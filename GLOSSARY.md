# Quote-to-cash (B)

The path a small service company's money takes from a sent quote to a received payment, and the automated follow-up along it. The demo company is fictional and Hungarian: an air-conditioning installer.

## Language

### The money path

**Quote**:
A priced offer sent to a customer for a specific piece of work. It is open until it is won, lost or expired. It is won or lost only by the Approver's Decision, never by a Reading alone.
_Avoid_: Offer, estimate, proposal (Proposal means something else here), deal

**Nudge**:
A follow-up message about an open Quote that has had no Reply.
_Avoid_: Follow-up, chaser

**Cadence**:
The rule that says on which days after sending a Quote a Nudge is due.
_Avoid_: Sequence, schedule, drip

**Reply**:
A message from the customer about a Quote.
_Avoid_: Response, answer

**Job**:
The work the company carries out after a Quote is won.
_Avoid_: Order, project, booking

**Invoice**:
A request for payment issued after a Job is done. It carries a net amount, VAT and a due date.
_Avoid_: Bill

**Reminder**:
A message about an Invoice that is past its due date and unpaid.
_Avoid_: Dunning letter, Nudge (a Nudge is about a Quote, a Reminder is about an Invoice)

**Payment**:
Money received against an Invoice.
_Avoid_: Transaction, settlement

**Amount**:
A sum of money in whole forints. Only code creates or changes an Amount.
_Avoid_: Price, value, total

### Who decides

**Reading**:
The model's structured interpretation of one Reply: what kind of Reply it is and what the customer asked for. A Reading is a claim, not a decision. No kind acts on its own: every Reply, accept and decline included, becomes a Proposal, and a Quote is won or lost only by the Approver's Decision (ADR 0004, ADR 0005).
_Avoid_: Classification, analysis, intent

**Wording**:
The text of a Nudge or Reminder as written by the model. A Wording contains no Amount and no date of its own; code inserts those.
_Avoid_: Draft, copy, message body

**Proposal**:
A step the system wants to take but may not take alone, waiting for the Approver.
_Avoid_: Suggestion, pending action, task

**Approval line**:
The rule that says which steps the system may take alone and which become a Proposal.
_Avoid_: Guardrail, threshold, human-in-the-loop

**Approver**:
The person at the company who accepts, edits or rejects a Proposal.
_Avoid_: User, owner, admin, manager

**Decision**:
The Approver's verdict on one Proposal. For a message: approved, approved with edits, or rejected. Other kinds of Proposal have their own verdicts.
_Avoid_: Review, action

**Category**:
A group of routine messages the Approval line treats as one: the first, second or third Nudge, the first or second Reminder. A Category either asks or goes alone.
_Avoid_: Type, class, template

**Promotion**:
Moving a Category from asking to going alone, after a run of approvals without edits. Only a Decision promotes. The reverse is a demotion.
_Avoid_: Auto-approve, trust level, whitelisting

**Number guard**:
The check that rejects a Wording containing a number, an Amount or a discount of its own. It is one part of the Wording check.
_Avoid_: Validator, filter, sanitizer

**Wording check**:
The one check every Wording passes before it is filled, whoever wrote it: the Model, or the Approver through an edit. Its parts are the Number guard, the rules on which slots a Wording may and must carry, and the rules on what a Wording may not claim.
_Avoid_: Validator, filter, number guard (the Number guard is only one part of it)

**Cast**:
The fictional customers of the demo company with their scripted Quotes, Replies and Payments.
_Avoid_: Scenario, fixtures, seed data

### The record

**Ledger**:
The append-only record of everything that happened. Every other view of the business is computed from it.
_Avoid_: Log, history, audit trail, database

**Entry**:
One fact in the Ledger, with the day it happened.
_Avoid_: Event, record, row

**Briefing**:
The morning summary for one day, computed from the Ledger: what was sent, won, issued and paid, and which Proposals are waiting.
_Avoid_: Report, digest, dashboard

**Demo day**:
The current day inside the demo. The visitor moves it forward; nothing in the demo reads the real date.
_Avoid_: Today, now, tick

### Proof

**Never-event**:
A thing the system must never do, as listed in the Brief. Each has a test that would fail if it happened.
_Avoid_: Invariant, guardrail, safety rule

**Evaluation set**:
A fixed set of made-up Replies, none of them in the Cast, each with its Label, kept to measure the model's Readings.
_Avoid_: Test set, benchmark, dataset

**Label**:
The kind of Reading a Reply should get, written by the project's authors, not by a customer. Readings are scored against Labels.
_Avoid_: Key, ground truth, expected answer

**False accept**:
A Reading of accept for a Reply whose Label is something else. A Reading of decline against another Label is a false decline.
_Avoid_: False positive, misread

**Recording**:
The committed output of one real model run: the Reading or Wording for every request the demo can make, with the model, the date and the Prompt version. The page replays it.
_Avoid_: Recorded run, snapshot, cache, fixtures

**Prompt version**:
A short fingerprint of the prompt texts. A Recording made under another Prompt version is stale.
_Avoid_: Prompt hash, prompt id

**Demo case**:
On the landing page, one Reply from the Cast with what the system did with it, marked as demo data, in the place a testimonial would take.
_Avoid_: Testimonial, review, quote card (a Quote is something else here)
