# A Reply read as decline waits for the Approver too

[ADR 0004](0004-an-accept-is-confirmed-by-the-approver.md) (2026-11-27) made a Reply read as accept wait for the Approver and kept decline acting alone: a decline Reading closed an open Quote as lost by itself. That rested on the first real model run, which read no Reply as decline that was not one, and on the fact that losing a Quote moves no money. The second run (2026-11-28, claude-haiku-5-5, prompt version 1acb4a2b6c7328; its report is `docs/measured.md` as committed in f130369, `git show f130369:docs/measured.md`) read E-83 of the evaluation set, labelled counter, as decline: "Ezt az ajánlatot így nem fogadjuk el, túl drága. Ha tudnának egy egyszerűbb, olcsóbb kivitelt ajánlani, azt szívesen megfontolnánk." The customer is asking for a cheaper offer. Under ADR 0004's rule that Reply, had it come in the demo, would have closed the Quote as lost with nobody looking.

The Owner decided (2026-11-29): a Reply the model reads as decline no longer closes an open Quote by itself. A decline Reading on an open Quote raises a `reply` Proposal like every other kind, and the Quote is lost only through the Approver's Decision with the verdict `lose`. No Reading wins or loses a Quote by itself. A Reply about a Quote that is no longer open was already a Proposal whatever its kind, and stays one. The verdicts `decide` accepts are unchanged ([docs/core-interface.md](../core-interface.md), "Replies").

## Considered options

- **Keep decline acting alone, as ADR 0004 did.** Rejected: the fact it rested on, no false decline, did not hold in the second run, and a counter-offer closed as lost drops a customer who still wants the job.
- **A new never-event 8 for losses.** Not chosen: never-event 7 is extended to losses, so the piece keeps seven never-events.

## Consequences

- Never-event 7: no Quote is won or lost without an approved Decision, whatever the Reading says. `src/core/never-events.test.ts` states it, and the full three-week runs in `src/demo/driver.test.ts` check it over the whole Ledger for every visitor.
- The demo's own Approver confirms every clean accept with `win` and every clean decline with `lose` on the day it arrives, in the weeks before day 0 as in the autoplay. So the three-week story keeps its outcome: the same Quotes are lost on the same days, and the Ledger holds one Proposal and one Decision more per decline. When the Cast's verdict can no longer take effect, because the visitor already closed the Quote or let it expire, the demo's Approver decides `noted`. This completes ADR 0004's sentence on the demo's Approver, which names only the accept.
- A visitor who decides nothing leaves the declines of the demo weeks waiting. Their Quotes count as open with a waiting Proposal in the Briefing and the money path, and their Reply has stopped the Cadence, so no Nudge goes out about them.
- A decline nobody answers leaves its Quote open until it expires. The Quote then counts as expired, not lost, and the Approver can only note the Reply or still win the Quote: those are the verdicts for an expired Quote.
- The page shows a decline on an open Quote under a heading of its own, saying that the model read it as a refusal and a person must confirm it. The button that confirms the Reading comes first: the view lists `lose` first for a decline and `win` first for an accept, so the highlighted button never wins a Quote the customer refused. Where that verdict is not offered, as for a decline on an expired Quote, the table's order stands.
- The reading prompt (prompt version 1acb4a2b6c7328, which the recording is keyed to) still tells the model that the program closes the Quote by itself after a decline. That is no longer true. It is to be corrected under a new prompt version, with a new recording.
- This supersedes the decline part of ADR 0004 and of the last consequence of [ADR 0003](0003-autonomy-is-earned-per-category.md). ADR 0004 keeps the first run's numbers.
