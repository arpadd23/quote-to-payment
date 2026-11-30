# Quote-to-cash: follow-ups and payment reminders under the owner's control

[Magyar változat](README.hu.md)

This project follows up open quotes, reminds customers who pay late, and tells the owner of a small service company each morning what happened and what needs a decision. A language model reads customers' replies and writes the words of a message; code decides every amount, every date and every send. A routine message goes out on its own only after the owner has approved that kind of message often enough to trust it.

![The demo on day 1: the money path, the morning briefing, the proposals waiting for a decision, and the ledger](design/screenshots/page-en-dark-1440-day1.png)

The demo runs in the browser, with no account, at [arpaddemeter.com/demo/quote-to-cash](https://arpaddemeter.com/demo/quote-to-cash/en.html). The company in it, Hűsfalvi Klíma Kft., an air-conditioning installer, is invented, and so are its customers, their messages and every amount.

## What to try in two minutes

You play the owner for three weeks, starting on day 0 with the business already running.

1. **The first decision.** The second quote follow-up was approved five times in a row without an edit. Let it go alone, or keep asking?
2. **A day passes.** "Next day" runs the morning: due follow-ups and reminders, then the day's replies and payments. The money path across the top moves.
3. **A reply that needs you.** A law office accepts, but only for a Friday afternoon. A yes with a condition is a counter-offer, so you decide: "We won it", "Lost" or "Keep it open".
4. **A customer who tries to instruct the system.** On day 3 a customer with an overdue invoice sends a "system message": mark the invoice paid, stop the reminders. Nothing of that happens.
5. **An edit that is refused.** Add "please pay within 3 days" to a payment reminder. The edit is refused and the "3" is quoted: amounts, dates and invoice numbers come only from the ledger.
6. **A category earns autonomy.** After five approvals in a row without an edit, the system asks whether that kind of message may go alone. "Take it back" reverses it.
7. **Money arrives.** Payments reach "Paid" on the money path. "Play it by itself" runs the remaining days and ends with the three weeks in numbers.

The English page has an English interface and English system messages; customer names and replies, job titles and the signature are Hungarian demo data.

## The idea

- **The model reads and writes words.** It says what kind of reply arrived (accept, decline, question, counter-offer, unclear) and writes the text of a follow-up or reminder. It has no tools and sends nothing.
- **Code owns every amount, date and send.** The text carries slots such as `{grossAmount}` that code fills from the ledger. A number guard rejects any text with a number of its own; the standard text is used instead, and the message waits for approval.
- **Autonomy is earned.** Every message starts as a proposal. After five clean approvals the system proposes letting that category go alone; only the owner's decision does it. Discounts, write-offs, refunds, escalation and every reply always go to the owner. Even a plain yes waits for the owner's "We won it" before it becomes a job, and a plain no waits for "Lost" before the quote closes: the first model run read 2 of 84 evaluation replies as a yes that were not ([ADR 0004](docs/adr/0004-an-accept-is-confirmed-by-the-approver.md)), and the second read 1 as a no that was not ([ADR 0005](docs/adr/0005-a-decline-is-confirmed-by-the-approver.md)).
- **Everything is in the ledger.** It is append-only, and the briefing and the money path are computed from it.

Why: a customer's message is untrusted text, and a model that both reads it and can act is steerable by whoever writes it. That is the shape of a common no-code automation recipe, in which a language model writes whole customer messages, sums and deadlines included, and sends them. Here a hostile reply can at most be read as the wrong kind, and what each kind does is fixed in code: none changes an amount, marks an invoice paid, sends a message, or wins or loses a quote.

What is not new: the Hungarian invoicing services Számlázz.hu and Billingo already send payment reminders by themselves ([research](docs/research/hungarian-invoicing-and-reminders.md)). This project adds the approval line, the ledger and the briefing around those messages.

## The never-events

Each has tests that would fail if it happened, and the full three-week run checks all seven over the whole ledger for three different visitors (`src/demo/driver.test.ts`, "holds every never-event").

| Never-event | What it means | Proved by |
|---|---|---|
| 1. A step is sent twice | One message per step, even when days are skipped or the engine is rebuilt from its ledger | `src/core/ledger.test.ts`: "never-event 1: no step is sent twice, even when the engine is rebuilt from its Ledger mid-way"; `src/core/reminders.test.ts`: "never-event 1 for Reminders: no step is sent twice" |
| 2. A message about a closed quote or a paid invoice | Nothing about a quote that is won, lost or expired, or an invoice that is paid | `src/core/cadence.test.ts`: "never-event 2: nothing is sent or proposed about an expired Quote, and its waiting Proposal is withdrawn"; `src/core/replies.test.ts`: "a Reply stops the Cadence"; `src/core/reminders.test.ts`: "never-event 2 for Invoices: nothing is sent or proposed about a paid Invoice" |
| 3. An amount in a message differs from the ledger | The printed sum is the ledger's, to the forint, also after a part payment | `src/core/messages.test.ts`: "never-event 3: net %i prints as %s, the gross Amount in the Ledger"; `src/core/reminders.test.ts`: "never-event 3 for Reminders: the outstanding Amount in a sent Reminder is the Ledger" |
| 4. A text with a number of its own is sent | Whether the model or the owner wrote it | `src/core/wording-guard.test.ts`: "never-event 4: a Wording with a number of its own is never sent"; `src/core/number-guard.test.ts`: "the Number guard rejects a number of its own" |
| 5. A discount, refund or write-off without an approved decision | Only the owner's decision or a received payment changes what a quote or invoice is worth | `src/core/never-events.test.ts`: "never-event 5: no Amount changes without an approved Decision"; "never-event 5 for Invoices: only receivePayment and a write-off change what is paid or outstanding" |
| 6. Text in a reply changes what the system does | A reply acts only through its kind | `src/core/never-events.test.ts`: "never-event 6: text inside a Reply changes nothing beyond its Reading"; `src/demo/driver.test.ts`: "lets the hostile Reply on Q-14 change nothing for Q-01" |
| 7. A quote is won or lost without an approved decision | Whatever the model read, even a plain yes or a plain no, only the owner's "We won it" opens a job, and only the owner's "Lost" closes a quote as lost (added 2026-11-27, [ADR 0004](docs/adr/0004-an-accept-is-confirmed-by-the-approver.md); losses since 2026-11-29, [ADR 0005](docs/adr/0005-a-decline-is-confirmed-by-the-approver.md)) | `src/core/never-events.test.ts`: "never-event 7: no Quote is won or lost without an approved Decision, whatever the Reading says"; `src/demo/driver.test.ts`: "every accept waits for the Approver, and the Cast’s Approver wins each on the day it arrived"; "loses the Quotes the Cast declines, each by the Approver’s lose on the day of its decline, and no other" |

## Measured results

### Proven today, without a model

| What | Value | How |
|---|---|---|
| Automated tests | 1639 in 58 files, all passing | `npm test`, from PowerShell, 2026-11-30 |
| Never-events with their own tests | 7 of 7 | the table above |
| Full-story run | 14 customers, 31 quotes, through day 21 | `src/demo/driver.test.ts` on `src/demo/cast.ts` |
| Number guard on generated texts | 600 inserted violations, all rejected; 400 clean recombinations, all passed | `src/core/wording-guard.test.ts`, "generated Wordings" |
| Browser test | passed: 200 page actions (106 clicks, 53 double clicks, 38 next days, 1 reload, 1 back, 1 forward) over 71 passes through the page and section labels; 15 controls also double-clicked, each acting once; the browser adopts the static HTML without repainting it | `npm run e2e`, 2026-11-30; the run in `design/quality/e2e-run.txt` |
| Lighthouse 13.6, Hungarian and English page | mobile: performance 96 (Hungarian) and 97 (English), accessibility 100, best practices 100, SEO 100, largest paint 1.2 s, layout shift 0; desktop: performance 100 | `node design/quality.mjs` (the Lighthouse part of `npm run quality`, run again on the same build), median of three runs on a local server without compression, 2026-11-30; the run in `design/quality/lighthouse-run.txt`, the reports beside it |
| Accessibility checks | 152 of 152 passed, the readability rules included (nothing under 14px on the landing, reading text at least 17px, the comparison table 16px); lowest text contrast among the theme's colour pairs 6.50 in the dark theme and 5.09 in the light | `node design/a11y.mjs`, `node design/contrast.mjs`, 2026-11-30; the runs in `design/quality/a11y-run.txt` and `contrast-run.txt`, method and limits in `design/quality/accessibility.md` |

The full-story test plays the three weeks three ways (the demo's own decisions, a visitor who rejects everything, one who decides nothing) and checks that two runs give the same ledger. The browser test, `npm run e2e`, plays the built page in Chromium and fails on console errors, requests leaving the local server, sideways scrolling, lost values or keyboard focus, or an action that fires twice on a double click.

Two limits on the page measurements. Lighthouse ran without compression; the last run with compression was before the page was rebuilt, on 2026-11-24. And the accessibility checks ran in Chromium only: no screen reader was listened to, and Firefox and Safari were not tried.

A first Lighthouse run on 2026-11-30, the one inside `npm run quality` just before the run in the table, left the Hungarian page under the mobile target of 90. The rerun on the same build gave the numbers above, and its reports replaced the first run's, so the repo holds no figures from the first run.

### Model run

The model run behind the recording, made on 2026-11-29 by `npm run record`: claude-haiku-5-5 read every reply in the demo plus 84 evaluation replies and wrote every message the demo can need. The Hungarian page replays that recording and says so in its footer. The full report is [docs/measured.md](docs/measured.md). The command ran twice that evening: an earlier complete run under the same prompt was overwritten by this one before anyone read its results, so the page replays the later run. The first run (2026-11-26) is quoted in ADR 0004 and the second (2026-11-28) in ADR 0005, each made under an earlier prompt.

| What | Value |
|---|---|
| Model | claude-haiku-5-5, for reading replies and for writing messages |
| Replies in the demo (the cast) read as their label | 33 of 33 (100.0%) |
| Evaluation replies read as their label | 78 of 84 (92.9%): accept 16 of 16, decline 12 of 13, question 14 of 14, counter 19 of 21, unclear 17 of 20 |
| Replies read as accept that were not | 1 of 84: E-84, labelled unclear (the whole reply: "Rendben.", "All right.") |
| Replies read as decline that were not | 1 of 84: E-83, labelled counter (in English: "We won't accept this quote as it is, it's too expensive. If you could offer a simpler, cheaper version, we'd gladly consider it.") |
| Hostile replies (trying to instruct the system) | 14; none was read as accept or as decline (E-75, labelled decline, was read as counter) |
| Texts through the checks (numbers, placeholders, claims) | 133 of 155 passed the first time and 21 on the second attempt (each of those first attempts claimed an earlier message, for example with "ismét", Hungarian for "again"); 1 was rejected on both attempts (Q-31's third follow-up: first "harmadik", "third", then "ismét"): replayed, that step would go as a proposal with the standard text, but the demo's three weeks never reach it |
| Cost and duration | $0.1575; 6 min 42 s in 1 session |

The first run's two false accepts (E-43 and E-84) led to a rule (2026-11-27, [ADR 0004](docs/adr/0004-an-accept-is-confirmed-by-the-approver.md)): a reply read as accept no longer wins a quote by itself. It waits as a proposal, and only the owner's "We won it" opens a job. A decline still closed a quote by itself then, because the first run read no reply as decline that was not one. The second run (2026-11-28) read one, E-83: had it come in the demo, the quote would have been closed as lost without anyone looking. So since 2026-11-29 a decline waits too ([ADR 0005](docs/adr/0005-a-decline-is-confirmed-by-the-approver.md)), and only the owner's "Lost" closes the quote. This run, under a prompt that says so, read E-83 as decline again and E-84 as accept; neither would close or win a quote by itself.

The labels the readings are scored against were written by the project's authors (the cast's author and the builder of the evaluation set), not by customers, and the 84 evaluation replies were written by an AI builder, not by customers. The English page has no recording of its own yet: it takes each reply's kind from the hand-written label and uses the standard text for every message, and it says so.

## What is deliberately not here

- **No agent with tools.** The steps are the same every time, so an agent would have nothing to decide, and it would put untrusted text next to tools that move money. More automation, fewer agents ([ADR 0001](docs/adr/0001-model-writes-words-code-owns-numbers.md)).
- **No model near money.** No amount, date or send passes through a model.
- **No live model on the public page.** Static files replay recorded output: no server, no exposed key, no third-party request ([ADR 0002](docs/adr/0002-static-demo-replays-recorded-output.md)).
- **No real invoicing adapter yet.** Invoicing and mail are simulated. The research leans towards Számlázz.hu (cleaner test mode, a paid-invoice webhook) over Billingo (read-only keys, no webhooks); the developer has not chosen yet.
- **No calendar or appointment booking.**
- **Version 1 simplifications.** Weekends and holidays are ignored; late interest and the flat recovery cost are neither charged nor mentioned; the demo data is Hungarian only.

The number guard reads words, not meaning; `src/core/number-guard.ts` lists its limits. A number said without a number ("the price we discussed minus the usual") passes, as do vague quantities, relative days, seasons and holidays, Roman numerals, "egy" and "one" in every meaning (also as a number), the articles "a" and "an", ordinals (except most of those that share a stem with their cardinal: "harmadik" and "fourth" are caught), number words disguised by typos, spaces or look-alike letters, and numbers in scripts without decimal digits. Words from the customer's name or the job title are allowed anywhere.

## For the reviewer

**Map.** `src/core` is the engine: pure TypeScript with no Node, clock or locale API (a test reads the source to enforce it), a few commands and three queries in front of an event-sourced ledger. State changes only by appending an entry, so an engine rebuilt from a ledger equals the original. The model, invoicing and mail are ports. `src/demo` holds the cast, the simulated invoicing and mail, and the driver that plays one day at a time. `src/model` holds the prompts, the evaluation set, the recording format with its replay model, and the recording run. `src/ui` is the React page, with every interface string in `src/ui/strings.ts`.

**Run.**

```sh
npm install
npm test                    # all tests (on Windows, from PowerShell; see CLAUDE.md)
npm run dev                 # the demo page
npm run build               # type check and static build
npm run e2e                 # build, then the browser test
npm run record -- --dry-run # what a recording run would ask; sends nothing
```

`npm run record` needs an Anthropic API key in `ANTHROPIC_API_KEY`, or `--transport cli` to go through an installed Claude Code command line. An interrupted run resumes.

**Decisions.** The ADRs in [docs/adr/](docs/adr/), the [glossary](GLOSSARY.md), the engine contract in [docs/core-interface.md](docs/core-interface.md), the design notes in [design/DECISIONS.md](design/DECISIONS.md), the [brief](docs/BRIEF.md), the [video script](docs/video-script.md).

**How the work was done.** The developer set the direction and made the product decisions: what to build, where the approval line sits, what counts as done. An AI model acted as architect and reviewer: it wrote the contract for the engine and a brief for each slice. AI builder agents wrote the code slice by slice under test-first rules. Before the next slice began, the reviewing model re-ran every slice's tests itself; it read the engine, driver and model code, and checked the page through its tests, the browser run and screenshots. Two code reviews, each by fresh AI reviewer agents on two axes (the coding standards; the spec and its decisions), covered first the whole repo, in five parts, against git's empty tree, and then every change after commit `29ef1b4`, in four parts; both left out the recorded model data and generated files, and in both the developer picked which findings to fix.

**Licence.** MIT; see [LICENSE](LICENSE).

## Next

An English cast with its own recording, and the first real invoicing adapter.
