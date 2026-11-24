# The model writes words; code owns every amount, date and send

The source material this project answers (a "follow-up closer" and "money chaser" built as AI workflows) lets a language model compose whole customer messages, including sums and deadlines, and send them. We split the work instead: the model only produces a Reading of a Reply and the Wording of a Nudge or Reminder, with no tools and no ability to send. Code decides who is contacted and when, inserts every Amount and date into the Wording, and performs every send. A guard rejects any Wording that contains a number of its own.

We chose this because a customer's Reply is untrusted text, and a model that both reads it and can act is steerable by whoever writes the Reply. It also makes the money path testable to the forint without calling a model.

## Considered options

- **Agent with tools** (model reads the Reply and calls "send", "mark won", "issue invoice" itself). Rejected: the steps are the same every time, so there is nothing for an agent to decide, and it puts untrusted input next to money-moving tools.
- **Model drafts the full message, human approves everything.** Rejected: approval fatigue. The Approval line should catch the few risky steps, not every routine Nudge.

## Consequences

- A Wording that needs a number it was not given (for example a discount) cannot be sent. It becomes a Proposal.
- Changing a sum never involves the model, so sum bugs are plain unit-test failures.
