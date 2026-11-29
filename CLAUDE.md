# B: Quote-to-cash

A portfolio piece: follow-up on quotes, invoice reminders and a morning briefing for a small Hungarian service company. Start with [docs/BRIEF.md](docs/BRIEF.md), then [GLOSSARY.md](GLOSSARY.md) and [docs/adr/](docs/adr/).

## How work is run here

The Owner set this method on 2026-11-24.

- **The main session is the brain.** It designs, writes a brief for each slice, reviews the result and talks to the Owner. It does not write production code itself.
- **Builders are Opus 5.5 subagents.** Spawn them with the Agent tool and `model: "opus"`, one slice each. A builder knows only what its brief says, so name the files to read, the slice's goal, what done looks like, and what is out of scope.
- **Test first.** Builders load `mattpocock-skills:tdd` and work red, green, refactor. A slice is done when its tests pass and the brain has run them itself and read the diff. A builder's report is a claim, not proof.
- **Grill before guessing.** If a business rule is unclear or looks wrong, ask the Owner with `mattpocock-skills:grilling` instead of picking silently. Update GLOSSARY.md the moment a term is settled.
- **Standards.** Code follows [CODING_STANDARDS.md](CODING_STANDARDS.md); a code review checks against it.
- **Lanes (the Owner's decisions, 2026-11-28 and 2026-11-29).** Before each piece of work, name a lane in one sentence. Light work is built without asking for a GO. In every other lane an approved ticket or spec is the GO: build without asking again, decide the implementation details yourself and list them in the final report; ask before the build only if no approved ticket or spec exists, or the decision would change what the product does or contradict the spec.
  - **Light**, when all of these hold: at most two source files; no new Owner decision, and no change to the spec, the glossary or an ADR; no change to the core's contract, the Ledger's shape, or recorded and measured data (`src/model/recorded/`, `docs/measured.md`); nothing the Owner approves from screenshots; about an hour or less. It is never light if the lane is unsure, if the work touches the push gate or the checking tools, or if it deletes anything outside the repo. How it runs: state the lane and 1-3 "done when" lines, then build without waiting; one builder with a short brief; the brain runs the affected tests and reads the diff once; local commit; a report at the end. No grilling, no spec, no ticket, no two-axis code review.
  - **Standard and full:** the method above, unchanged. The tickets are standard work, and page and design work keeps its `webdesign-playbook` gates.
  - **Stepping up:** if a light piece needs an Owner decision, would change the spec, or its fix fails twice, stop; it becomes standard work. An unclear business rule is never light: "Grill before guessing" still applies.
  - The Boundaries section holds in every lane.
- **Measured line (the Owner's decision, 2026-11-28).** When a ticket closes, add a `Measured:` line under its `Status:` line: lane · number of sessions · time of the first and the last commit · fix commits after the review · questions put to the Owner during the build. A ticket's slice is committed once the brain has run the tests and read the diff, before the review, so the review's fixes are commits of their own. Commit times and fix commits come from git; the sessions and the questions are written by the session that closes the ticket, never estimated later. Light work needs no extra line.
- **Page and design work** runs through the `webdesign-playbook` gates: brief, design system with a style tile, page plan with the full copy, building in blocks with screenshots, a measured quality gate. Each decision comes with one recommended option, and the Owner approves from screenshots.

## Boundaries

- Work only inside `C:/Mr_Rick/B`. `C:/Mr_Rick/A` belongs to another tab that is running at the same time; reading or writing there causes collisions.
- Commit each slice locally as soon as the brain has verified it (tests run, diff read) and before the next builder starts. Never run `git push` directly. A push goes only through the Owner's push gate (`safe-push.ps1`: read-only preflight first, then the Owner's exact approval line), from `feat/portfolio-b` or another `feat/*`-style branch, never `main`, and only after the Owner's separate approval for that push. The remote is `origin` (arpadd23/quote-to-payment).
- No real customer data and no secrets in the repo. An API key comes from the environment and only the Owner can provide it.
- Talk to the Owner in Hungarian. Code, comments and docs are English. Interface text and demo data are Hungarian.
- Write paths with forward slashes in scripts and docs.

## Commands

Run them from PowerShell. Measured 2026-11-24: under Git Bash after `cd /c/Mr_Rick/B`, Vitest 4 fails to collect any test with "Cannot read properties of undefined (reading 'config')", while the same command from PowerShell passes. That failure is the shell, not the code.

- `npm test`: every test once (Vitest; tests sit next to the code as `*.test.ts`); `npm run test:watch` watches; `npm run coverage` adds coverage.
- `npm run typecheck` checks `src/`; `npx tsc --noEmit -p scripts/tsconfig.json` checks `scripts/`.
- `npm run check:readme`: runs the tests, then checks that both READMEs state the measured test and file counts.
- `npm run check:history`: scans the whole git history (every ref, local branches included) for e-mail addresses, user-folder paths and keys; the last line is `HISTORY CHECK PASSED` or `HISTORY CHECK FAILED`, read from the text. `npx tsx scripts/check-history.ts <repo>` checks another repo.
- `npm run dev`: the demo page at `http://localhost:5173/`, and the component showcase at `/showcase.html` (hand-written fixture values, so the build leaves it out). `npm run build`: the static build in `dist/`.
- `npm run e2e`: builds, then plays the demo in a real browser.
- `node design/a11y.mjs` (after a build): accessibility and readability checks. `node design/contrast.mjs`: text contrast in both themes.
- `npm run screenshots` and `npm run quality` (Lighthouse) build first. They, `npm run e2e` and `node design/a11y.mjs` **rewrite tracked files** in `design/screenshots/` and `design/quality/` (the last two their run files, `e2e-run.txt` and `a11y-run.txt`): commit the new ones or `git restore design/screenshots design/quality` afterwards.
- `npm run record` is a real model run and can spend money: it runs only with the Owner's separate approval and a stated `--max-usd` cap, and the Owner starts it. `npm run record -- --dry-run` sends nothing.

## Where things are

- The core's contract: [docs/core-interface.md](docs/core-interface.md).
- The landing: [design/DESIGN_SYSTEM.md](design/DESIGN_SYSTEM.md) (layout and the readability rules) and [docs/landing-copy.md](docs/landing-copy.md) (the approved copy).
- The recorded model run's measurements: [docs/measured.md](docs/measured.md).
- The coding rules: [CODING_STANDARDS.md](CODING_STANDARDS.md).

## Agent skills

### Issue tracker

Local markdown under `.scratch/`, kept out of git. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
