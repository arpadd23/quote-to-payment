# Routine messages start as Proposals and earn the right to go alone

ADR 0001 rejected "a human approves every message" because of approval fatigue. The Owner then decided (2026-11-24) that the opposite default, routine Nudges and Reminders going out alone from the first day, asks for trust nobody has yet. So every Nudge and Reminder starts as a Proposal. Messages are grouped into Categories (first Nudge, second Nudge, third Nudge, first Reminder, second Reminder). When the Approver has approved a Category a set number of times in a row without editing, the system raises a Proposal to promote it; if the Approver accepts, that Category goes alone from then on. The Approver can demote a Category at any time.

The source material says to approve things "until you trust it". This makes that sentence a counted rule with a record in the Ledger.

## Considered options

- **Routine messages alone from day one.** Rejected by the Owner: the first week is exactly when wording mistakes are most likely and least visible.
- **Everything is a Proposal forever.** Rejected in ADR 0001: approval fatigue turns the Approver into a rubber stamp.
- **Promote automatically once the count is reached.** Rejected: widening what the system may do alone is itself a step the Approval line should catch.

## Consequences

- An edit or a rejection resets the count for that Category. So does a rejected promotion.
- A Category that goes alone still becomes a Proposal when its Wording fails the number guard and the standard text is used instead.
- Accept and decline Replies are not messages and are not Categories. Since 2026-11-27 an accept waits for the Approver's Decision ([ADR 0004](0004-an-accept-is-confirmed-by-the-approver.md)), and since 2026-11-29 a decline does too ([ADR 0005](0005-a-decline-is-confirmed-by-the-approver.md)).
