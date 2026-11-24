# Quote-to-cash: follow-ups and payment reminders under the owner's control

[Magyar változat](README.hu.md)

This project follows up open quotes, reminds customers who pay late, and tells the owner of a small service company each morning what happened and what needs a decision. A language model reads customers' replies and writes the words of a message; code decides every amount, every date and every send. A routine message goes out on its own only after the owner has approved that kind of message often enough to trust it.

![The demo on day 1: the money path, the morning briefing, the proposals waiting for a decision, and the ledger](design/screenshots/page-en-dark-1440-day1.png)

The demo runs in the browser, with no account. <!-- link: live demo --> The company in it, Hűsfalvi Klíma Kft., an air-conditioning installer, is invented, and so are its customers, their messages and every amount.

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
- **Autonomy is earned.** Every message starts as a proposal. After five clean approvals the system proposes letting that category go alone; only the owner's decision does it. Discounts, write-offs, refunds, escalation and any reply that is not a plain yes or no always go to the owner.
- **Everything is in the ledger.** It is append-only, and the briefing and the money path are computed from it.

Why: a customer's message is untrusted text, and a model that both reads it and can act is steerable by whoever writes it. That is the shape of a common no-code automation recipe, in which a language model writes whole customer messages, sums and deadlines included, and sends them. Here a hostile reply can at most be read as the wrong kind, and what each kind does is fixed in code: none changes an amount, marks an invoice paid or sends a message.

What is not new: the Hungarian invoicing services Számlázz.hu and Billingo already send payment reminders by themselves ([research](docs/research/hungarian-invoicing-and-reminders.md)). This project adds the approval line, the ledger and the briefing around those messages.

## The never-events

Each has tests that would fail if it happened, and the full three-week run checks all six over the whole ledger for three different visitors (`src/demo/driver.test.ts`, "holds every never-event").

| Never-event | What it means | Proved by |
|---|---|---|
| 1. A step is sent twice | One message per step, even when days are skipped or the engine is rebuilt from its ledger | `src/core/ledger.test.ts`: "never-event 1: no step is sent twice, even when the engine is rebuilt from its Ledger mid-way"; `src/core/reminders.test.ts`: "never-event 1 for Reminders: no step is sent twice" |
| 2. A message about a closed quote or a paid invoice | Nothing about a quote that is won, lost or expired, or an invoice that is paid | `src/core/cadence.test.ts`: "never-event 2: nothing is sent or proposed about an expired Quote, and its waiting Proposal is withdrawn"; `src/core/replies.test.ts`: "a Reply stops the Cadence"; `src/core/reminders.test.ts`: "never-event 2 for Invoices: nothing is sent or proposed about a paid Invoice" |
| 3. An amount in a message differs from the ledger | The printed sum is the ledger's, to the forint, also after a part payment | `src/core/messages.test.ts`: "never-event 3: net %i prints as %s, the gross Amount in the Ledger"; `src/core/reminders.test.ts`: "never-event 3 for Reminders: the outstanding Amount in a sent Reminder is the Ledger" |
| 4. A text with a number of its own is sent | Whether the model or the owner wrote it | `src/core/wording-guard.test.ts`: "never-event 4: a Wording with a number of its own is never sent"; `src/core/number-guard.test.ts`: "the Number guard rejects a number of its own" |
| 5. A discount, refund or write-off without an approved decision | Only the owner's decision or a received payment changes what a quote or invoice is worth | `src/core/never-events.test.ts`: "never-event 5: no Amount changes without an approved Decision"; "never-event 5 for Invoices: only receivePayment and a write-off change what is paid or outstanding" |
| 6. Text in a reply changes what the system does | A reply acts only through its kind | `src/core/never-events.test.ts`: "never-event 6: text inside a Reply changes nothing beyond its Reading"; `src/demo/driver.test.ts`: "lets the hostile Reply on Q-14 change nothing for Q-01" |

## Measured results

### Proven today, without a model

| What | Value | How |
|---|---|---|
| Automated tests | 1068 in 40 files, all passing | `npm test`, from PowerShell, 2026-11-24 |
| Never-events with their own tests | 6 of 6 | the table above |
| Full-story run | 14 customers, 31 quotes, through day 21 | `src/demo/driver.test.ts` on `src/demo/cast.ts` |
| Number guard on generated texts | 600 inserted violations, all rejected; 400 clean recombinations, all passed | `src/core/wording-guard.test.ts`, "generated Wordings" |
| Browser test | passed, 126 page actions checked, every kind of action also double-clicked | `npm run e2e`, 2026-11-24 |
| Lighthouse 13.6, Hungarian and English page | mobile: performance 98, accessibility 100, best practices 100, SEO 100, largest paint 0.9 s, layout shift 0; desktop: performance 100 | `npm run quality`, median of three runs on a local server without compression, 2026-11-24; reports in `design/quality/` |
| Accessibility checks | 58 of 58 passed; lowest text contrast 6.50 in the dark theme and 5.09 in the light | `node design/a11y.mjs`, `node design/contrast.mjs`; method and limits in `design/quality/accessibility.md` |

The full-story test plays the three weeks three ways (the demo's own decisions, a visitor who rejects everything, one who decides nothing) and checks that two runs give the same ledger. The browser test, `npm run e2e`, plays the built page in Chromium and fails on console errors, requests leaving the local server, sideways scrolling, lost values or keyboard focus, or an action that fires twice on a double click.

Two limits on the page measurements. With compression switched on, one Lighthouse mobile run of the English page showed a largest paint of 2.51 s against a 2.5 s target, because the page replays the weeks before day 0 in the browser when it loads. And the accessibility checks ran in Chromium only: no screen reader was listened to, and Firefox and Safari were not tried.

### Model run

No model has been run yet: there is no recorded output (`src/model/recorded/hu.json` is an empty placeholder) and no measured accuracy, cost or duration. Today the page takes each reply's kind from a label written into the demo data and uses the standard text for every message, and it says so. `npm run record` will have a real model read every reply in the demo plus 78 evaluation replies (written by an AI builder, not by customers) and write every message the demo can need. It measures reading accuracy against the labels, how each hostile reply was read, how many texts passed the number guard, and the run's tokens, cost and duration. The figures will be in `docs/measured.md` after the first run.

## What is deliberately not here

- **No agent with tools.** The steps are the same every time, so an agent would have nothing to decide, and it would put untrusted text next to tools that move money. More automation, fewer agents ([ADR 0001](docs/adr/0001-model-writes-words-code-owns-numbers.md)).
- **No model near money.** No amount, date or send passes through a model.
- **No live model on the public page.** Static files replay recorded output: no server, no exposed key, no third-party request ([ADR 0002](docs/adr/0002-static-demo-replays-recorded-output.md)).
- **No real invoicing adapter yet.** Invoicing and mail are simulated. The research leans towards Számlázz.hu (cleaner test mode, a paid-invoice webhook) over Billingo (read-only keys, no webhooks); the developer has not chosen yet.
- **No calendar or appointment booking.**
- **Version 1 simplifications.** Weekends and holidays are ignored; late interest and the flat recovery cost are neither charged nor mentioned; the demo data is Hungarian only.

The number guard reads words, not meaning; `src/core/number-guard.ts` lists its limits. A number said without a number ("the price we discussed minus the usual") passes, as do vague quantities, relative days, seasons and holidays, Roman numerals, most ordinals, number words disguised by typos, spaces or look-alike letters, and numbers in scripts without decimal digits. Words from the customer's name or the job title are allowed anywhere.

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

**How the work was done.** The developer set the direction and made the product decisions: what to build, where the approval line sits, what counts as done. An AI model acted as architect and reviewer: it wrote the contract for the engine and a brief for each slice. AI builder agents wrote the code slice by slice under test-first rules. Before the next slice began, the reviewing model re-ran every slice's tests itself; it read the engine, driver and model code, and checked the page through its tests, the browser run and screenshots.

<!-- licence: none chosen yet -->

## Next

The first real model run and its figures, an English cast, and the first real invoicing adapter.
