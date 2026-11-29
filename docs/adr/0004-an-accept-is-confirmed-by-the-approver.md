# A Reply read as accept waits for the Approver; only a decline acts alone

Its decline part is superseded: since 2026-11-29 a decline waits for the Approver too ([ADR 0005](0005-a-decline-is-confirmed-by-the-approver.md)).

Until 2026-11-27 an accept Reading on an open Quote won the Quote and opened a Job by itself, and a decline lost it by itself; only question, counter and unclear became a Proposal. The first real model run (2026-11-26, claude-haiku-5-5; its report is `docs/measured.md` as it stood until commit b925214, `git show b925214:docs/measured.md`, since the file now holds the next run) read all 33 Replies of the Cast right, but on the 84-item evaluation set it read 2 Replies that were not an accept as accept: E-43, labelled counter ("Megrendeljük. Természetesen abban a formában, ahogy telefonon megbeszéltük, a csendesebb beltéri egységgel."), and E-84, labelled unclear ("Rendben."). Under the old rule both would have been marked won, with a Job and later an Invoice, and nobody would have looked.

The Owner decided (2026-11-27): a Reply the model reads as accept may mark the Quote won only after the Approver approves it. An accept Reading on an open Quote therefore raises a `reply` Proposal, as question, counter and unclear do, and the Quote is won only through the Approver's Decision with the verdict `win`. A decline is not changed by this decision: a decline Reading still closes an open Quote as lost by itself. A Reply about a Quote that is no longer open was already a Proposal whatever its kind, and stays one.

The same run read no Reply as decline that was not labelled decline (0 of 84 in the evaluation set, 0 of 33 in the Cast), and losing a Quote moves no money and starts nothing; winning one starts a Job and an Invoice.

## Considered options

- **Keep accept acting alone.** Rejected: 2 false accepts in 84 is a measured rate of steps that start a Job and an Invoice with nobody looking.
- **Make decline wait for the Approver too.** Not chosen: the Owner kept decline as it was. The facts beside it: the run measured no false decline, and a Quote lost by mistake starts no Job and no Invoice.

## Consequences

- Never-event 7: no Quote is won without an approved Decision, whatever the Reading says. `src/core/never-events.test.ts` states it, and the full three-week runs in `src/demo/driver.test.ts` check it over the whole Ledger for every visitor.
- The demo's own Approver confirms every accept with `win` on the day it arrives, so the three-week story still reaches Jobs, Invoices and Payments. A visitor who loses every Reply, or decides nothing, leaves the accepts of the demo weeks unwon.
- The page shows an accept on an open Quote as a Proposal of its own heading, saying that the model read it as an acceptance and a person must confirm it.
- A waiting accept counts as an open Quote and a waiting Proposal in the Briefing and the money path, and its Reply has stopped the Cadence, so no Nudge goes out about it while it waits.
- The reading prompt (prompt version 067b8c33c4c183, which the recording is keyed to) still tells the model that the program acts on its own after accept and decline. That is no longer true for accept. It was left as it is so the recording stays valid without a new paid run; it can only make the model more careful about accept. The next prompt change should correct it. Corrected on 2026-11-28: prompt version 1acb4a2b6c7328 says that a decline closes the Quote by itself and that a person confirms an accept, and the page replayed a new recording made under it (its report: `git show f130369:docs/measured.md`). That run read the same two Replies as accept, and one Reply labelled counter as decline (E-83), so the first run's "no false decline", which the decision about decline rests on, did not hold in it.
- This supersedes the last consequence of [ADR 0003](0003-autonomy-is-earned-per-category.md) for accept.
