# Coding standards

The rules a code review holds this repo to. Each one is already decided; its source has the full text and wins if the two ever differ. **Checked by** names what enforces a rule today; **Not yet enforced** marks a rule a mechanical check could take over later.

## 1. The model writes words; code owns every Amount, date and send

The model returns only a Reading or a Wording and has no tools. Code decides who is contacted and when, inserts every Amount and date, and performs every send. *Why:* a Reply is untrusted text, and a model that can act is steerable by whoever writes it. *Source:* [ADR 0001](docs/adr/0001-model-writes-words-code-owns-numbers.md). *Checked by:* the Number guard (`src/core/number-guard.ts`) and its tests.

## 2. The core is pure TypeScript and reads no clock

`src/core` has no Node-only dependency, and nothing reads the real date: the Demo day lives in the Ledger and moves only when the engine is told to advance. *Why:* the same core runs in the tests and in the static page ([ADR 0002](docs/adr/0002-static-demo-replays-recorded-output.md)). *Source:* [docs/BRIEF.md](docs/BRIEF.md), "Shape"; [GLOSSARY.md](GLOSSARY.md), "Demo day". *Checked by:* `src/core/purity.test.ts`.

## 3. The Ledger only grows, and every view is computed from it

Entries are appended, never changed. The Briefing and every other view are computed from the Ledger by code, not counted by a model. *Why:* one record makes the money path testable to the forint. *Source:* [GLOSSARY.md](GLOSSARY.md), "Ledger"; [docs/BRIEF.md](docs/BRIEF.md), "What this is and who it is for". *Checked by:* `src/ui/no-arithmetic.test.ts` (the page adds no Amount of its own). *Not yet enforced:* that no code path rewrites an Entry.

## 4. Every interface string lives in one module, in both languages

Today that module is `src/ui/strings.ts`. *Why:* the interface is Hungarian with an English switch, and one module keeps the two languages side by side. *Source:* [docs/BRIEF.md](docs/BRIEF.md), "The demo". *Checked by:* `src/ui/strings.test.ts` (same keys, no empty value).

## 5. Recorded and measured data change only by re-running what wrote them

`src/model/recorded/` and `docs/measured.md` are written by `npm run record`; a changed prompt means a new prompt version and a new recording. Every measured or sales claim, in the READMEs and on the page, states only what the code or a measurement shows. *Why:* a visitor can check every claim against the repo. *Source:* [docs/measured.md](docs/measured.md), the line under the title; [ADR 0002](docs/adr/0002-static-demo-replays-recorded-output.md), "Consequences"; the Owner's decision of 2026-11-27. *Checked by:* `src/model/recorded.test.ts` (a recording made with other prompts is refused); `npm run check:readme` (the README test and test-file counts). *Not yet enforced:* hand edits to a recording, and every other measured claim.

## 6. The landing copy keeps the readability rules

Follow [design/DESIGN_SYSTEM.md](design/DESIGN_SYSTEM.md), "Readability rules": they are the single source and win over everything below them in that file. *Why:* the reader is a small-business owner who reads fast. *Checked by:* `design/a11y.mjs` (type sizes). *Not yet enforced:* the word and sentence budgets.

## 7. Every wait loop in a test or an instrument has an upper bound

A loop that waits for a condition (a Demo day, the demo being over, a promise being released, the page's day counter, a scroll settling) gives up after a fixed number of turns and fails with a message that names what it waited for. Tests wait through `boundedWait` in `src/core/test-wait.ts`, which `advanceTo` in `src/core/test-fakes.ts` uses. The browser instruments wait through `boundedWait` in `design/browser.mjs`, which `playTo` and `scrollSettled` use. Playwright's own waits (`waitForFunction`, `waitForSelector`, `waitForURL`, a locator's `waitFor`) end at their timeout, Playwright's default or a stated one, so they are bounded too, as long as none sets `timeout: 0`; a loop around one still goes through `boundedWait`. A loop that walks a finite input, such as the lexer in `src/ui/no-arithmetic.test.ts`, is not a wait. Production loops, such as the driver's play loop and the session's, are outside this rule. *Why:* an unbounded wait hangs the whole run instead of failing one test, and a wait that spins on microtasks is never stopped by Vitest's own timeout. *Source:* the Owner's decisions of 2026-11-27 (the rule, and that it covers the instruments too). *Checked by:* code review. This search finds the loops written as `while (` or `for (;;)`; the review also reads the change for a wait written another way, such as a callback that schedules itself again (as `scrollSettled` once did). Every other wait goes through one of the two helpers:

```
git grep -n -F -e "while (" -e "for (;;)" -- "*.test.ts" "*.test.tsx" "src/*/test-*.ts" "design/*.mjs"
```

## 8. Paths in scripts and docs use forward slashes

*Why:* on this project's Windows machines a backslash followed by a letter can turn into a control character on the way into a file. *Source:* [CLAUDE.md](CLAUDE.md), "Boundaries". *Not yet enforced* in the repo.

## 9. A test states what our own code does, once; nothing is written that nobody reads

A test asserts observable behaviour of this repo's code through its highest public seam (what the engine records, shows and sends, what replay does, what the page renders, what a script prints), not that a mock was called on the way. Shared, generic code is tested once, not again for each case that uses it: `boundedWait` has its own tests, and the tests that wait through it do not test it again. No file or section is written unless the next session or the reviewer will read it. *Why:* tests of mocks and repeated tests cost review time and prove nothing. *Source:* the Owner's decision of 2026-11-28. *Checked by:* code review, as a judgement call; no mechanical check can tell a test that proves something from one that repeats.
