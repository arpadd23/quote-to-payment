# Design decisions (slice 7a)

Visual and wording decisions the design system and the page plan did not settle, each with the reason and what was rejected. Read with [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) and [PAGE_PLAN.md](PAGE_PLAN.md). Items marked **confirm** need the brain or the Owner.

## Departures from the page plan (confirm)

1. **"Vegye vissza" became "Visszaveszem".** The plan's "Vegye vissza" is formal (magázó); every other string on the page speaks to the visitor informally ("Rád vár", "Ma nincs mit jóváhagynod", "Nyomd meg") and the other Proposal buttons are first person ("Jóváhagyom és elküldöm", "Szerkesztem", "Nem küldöm"). The accessible name is "Visszaveszem jóváhagyásra: <Category>". Rejected: keeping a single formal string in an informal page.
2. **Category names in words, not digits.** "Első ajánlat-emlékeztető", not "1. ajánlat-emlékeztető". In a sentence a digit forces the article choice ("az 1.", "a 2."), which the strings cannot know; words avoid the article entirely and read better in headings. English: "First quote follow-up".
3. **No middle-dot meta strings.** The plan's sketch joins things with "·" ("Hűsfalvi Klíma Kft. · demó, kitalált adatokkal", "7 · 3 412 600 Ft"). The page sets them as separate elements instead: the company name as the `h1` with the note beside it in muted text; each station shows its Amount on one line and its count ("7 árajánlat") on the next.
4. **Money path station labels have a one-line note** under the count ("még nem dőlt el", "határidőn belül", "a ki nem fizetett rész", "a főkönyv nyitása óta"). The plan gives only the five names; without the notes "Kiállított számla" and "Befizetve" are ambiguous (not yet due? paid since when?).
5. **The repeated "Következő nap" in the empty state is a quiet button**, not a second primary, to keep "one primary button per view". On a phone the primary is always visible in the bottom bar anyway.
6. **The agreed net Amount field sits behind a disclosure** ("Más összegben állapodtatok meg?") on every reply card. Shown open, it added a form field to every reply, including the two hostile ones, and made the middle column heavy. It opens by itself when it already has text, or when "Megnyertük" is pressed with an invalid value.
7. **English heading of the band is "The money path"**, the glossary's own phrase.
8. **The Approval line shows the run as "4/5 szerkesztés nélkül jóváhagyva"** at 13px beside the mode, and one legend line under the five rows explains the number and the threshold once.

## Layout

- **Desktop (1024 and wider):** three columns at `1fr / 1.7fr / 1.05fr`, separated by hairlines, the middle one widest because that is where the visitor acts and where the message box needs about 70 characters per line. From 1024 to 1279 the column padding drops from 32 to 24px.
- **768 to 1023 (not in the plan):** two columns, Briefing beside Proposals, the Ledger full width underneath (capped at 72ch). Rejected: the phone tabs at 768 (wastes the width) and three squeezed columns (the message box falls under 300px).
- **Under 768:** the plan's tabs (Rád vár, Összefoglaló, Főkönyv), built as an ARIA tablist with arrow, Home and End keys; region headings are visually hidden there because the tab names the region. The primary button moves to a fixed bottom bar (it stays in the header's DOM, so tab order does not change). Rejected: a separate mobile-only button (two primaries in the DOM).
- **Money path:** five columns on one hairline track with a dot per station; the line stops at the last station, so the path visibly ends at "Befizetve". Amounts are 26px from 1280, 20px from 1024, 17px from 768 to 1023 (all five stations fit), and on phones the strip scrolls inside itself with snap points. The strip becomes a focusable, labelled region only while it actually scrolls.
- **Ledger days before Demo day 0** show the date and "a demó előtt" instead of a negative day number.
- **No cards.** Proposals are separated by hairlines; the only boxed things are the message box (design system), the Reading (a `--sunken` panel with a hairline, no radius, to set the model's claim apart from the customer's words), and the two warnings.

## Type and colour

- **Plex Mono at 0.93em** inside running text. At the same pixel size Plex Mono sets visibly larger and heavier than Plex Sans; 0.93 evens them in a line. Big figures keep their set size relative to their parent.
- **Counts are mono too**, not only Amounts and dates: they are numbers the code computed from the Ledger, which is the rule the design system states ("mono means a number the code owns").
- **Mono is weight 500 only** (`font-synthesis: none`), the one file the site ships. The Mono file is Latin only; Hungarian month names need nothing beyond Latin-1, so no Latin-Extended Mono file was needed.
- **Status dots:** hollow ring in `--muted` for "asks first" and "open quote"; filled `--soft` for "goes alone" and neutral stations; `--amber` for overdue; `--central-ink` for paid; `--signal` only for "the text tried to instruct the system" and the Number guard refusal. Every dot sits beside words that say the same thing. Rejected: accent for "goes alone" (accent means "you can press this").
- **Overdue and paid Amounts are coloured** on the money path (amber, paid green). Everything else is text on background.
- **Warnings** (instruction attempt, refused edit) are a `--sunken` panel with a signal dot. Rejected: a coloured left stripe, which doubled the signal and read as a generic callout.

## Tokens added (all in `src/ui/styles/tokens.css`, marked "added")

| Token | Dark | Light | Why |
|---|---|---|---|
| `--accent-pressed` | `#c4dfeb` | `#133444` | A pressed state for the primary button, one step past hover in the same hue. |
| `--control-line` | `#62747c` | `#7c8486` | The site's `--line` (1.4:1 on the page) is a separator, too faint to mark the edge of a quiet button, input, select or switch. WCAG 1.4.11 needs 3:1 for a control's boundary. First set to `#5b6d75` / `#858d88`, which measured 2.96 and 2.93 on `--panel`, so both were stepped once more in the same hue. Hairlines between regions still use `--line`. |

No site token was changed.

## Interaction

- **Focus:** the site's rule (`outline: 3px solid var(--accent); outline-offset: 3px`) on `:focus-visible`, so mouse clicks do not leave rings. Controls inside a clipping edge (language switch, tabs, the scroll strip) use a negative offset so the ring is not cut off.
- **Edit state:** the body is a `contenteditable="plaintext-only"` box built once from the Wording; every slot is a `contenteditable=false` token carrying `data-slot`. A native `beforeinput` guard plus a Backspace/Delete guard refuse any edit whose range touches a token, so tokens can be neither typed over nor deleted (checked in Chromium: Backspace beside a token, select-all and type). Tab leaves the box. On submit the box is read back into a Wording with `{slot}` names, never values (checked: the Decision carries `{quoteDate}` and `{grossAmount}`). Selecting across a token and typing is refused as a whole; to change words on both sides, edit each side. The subject is a plain input. The signature is shown under the box, not editable, because the core adds it.
- **Agreed net Amount:** the field parses what people type ("527 760", "527.760", "527760 Ft"; commas in English), refuses fractions and zero, and shows the error on leaving the field. VAT and gross come in as props from whoever can compute them (the core); the field shows "–" until they arrive for the exact Amount typed.
- **Motion:** only `.is-new` (fade and 4px rise, 360ms, 70ms stagger) on Ledger rows and Proposals that the day brought. Under `prefers-reduced-motion` all animation and transition is off. The theme switch knob jumps rather than slides, because nothing else may animate.
- **Announcements:** one polite `role=status` region; the page passes it a sentence such as "3. nap: 2 új javaslat vár rád." The Number guard refusal uses `role=alert`, because it answers the visitor's own action.
- **Language:** the switch is a pair of links to `index.html` and `en.html` (the site's pattern), each with `hreflang`, `lang` and a visible "HU"/"EN" plus the language's own name for screen readers. Only the theme is stored (`localStorage` key `theme`, read before first paint by `public/theme-init.js`, a plain script because the CSP allows no inline script). Rejected: storing the language, which would redirect visitors away from the URL they chose. *(2026-12-01: the links are now `./` and `en`, the addresses the host serves the pages at. The host answers `index.html` and `en.html` with a 308 redirect to those addresses, so the file names cost every switch a redirect. `design/serve.mjs` now finds a page as the host does, so the checks follow the same links.)*
- **`<link rel="alternate" hreflang>`** was removed from the HTML heads: Vite treats its `href` as an asset and emitted a hashed copy of the other page.

## Data and wording

- The UI never formats through `Intl`. `src/ui/format.ts` prints Amounts exactly as the core prints them in messages (non-breaking spaces, "Ft" / "HUF"), and dates from the start date with UTC arithmetic.
- A value that ends in a period ("Kft.", "június 4.") followed by the sentence's own period keeps one period, the same rule the core's `fillSlots` applies in messages.
- Hungarian sentence templates never put a customer name or a job title where it would need a suffix: they sit after a colon, in brackets, or before "részére" / "részéről".
- Fixture numbers for day 3 were worked out once from the Cast (27% VAT, half up) and written into `src/ui/fixtures.ts` with the derivation in comments; the page adds nothing up. Invoice numbers (`HK-2026-0114` ...) are invented in a plausible style until the Invoicing port provides real ones. The showcase's "recorded run" footer uses sample values, labelled as such in the showcase; the real pages show the "no recording yet" variant, which is true today. *(2026-11-30: no longer so. The Hungarian page plays the recording of 2026-11-29 and its footer says so; the English page works from the Cast's labels and its footer says that. The showcase is served only by the dev server.)*

## Contrast (measured)

Measured with `node design/contrast.mjs`, which reads `src/ui/styles/tokens.css` directly. Floor 4.5 for text, 3 for non-text (focus ring, control edges, status dots). Disabled buttons (opacity 0.5) are exempt under WCAG 1.4.3 and not listed.

**Lowest text ratio: dark 6.50 (`--signal` on `--sunken`), light 5.09 (`--amber` on `--panel`). Pair fixed: `--control-line` on `--panel`, both themes (see Tokens added).**

| Foreground | Background | Dark | Light | Floor | Use |
|---|---|---|---|---|---|
| --text | --bg | 14.75 | 13.75 | 4.5 | body text, headings, message text |
| --text | --panel | 13.16 | 12.68 | 4.5 | body text, headings, message text |
| --text | --sunken | 13.94 | 13.03 | 4.5 | body text, headings, message text |
| --text | --code-bg | 15.38 | 13.72 | 4.5 | body text, headings, message text |
| --soft | --bg | 11.27 | 9.57 | 4.5 | secondary text |
| --soft | --panel | 10.05 | 8.83 | 4.5 | secondary text |
| --soft | --sunken | 10.64 | 9.07 | 4.5 | secondary text |
| --soft | --code-bg | 11.75 | 9.55 | 4.5 | secondary text |
| --muted | --bg | 7.48 | 5.63 | 4.5 | captions, notes, dates beside headings |
| --muted | --panel | 6.67 | 5.19 | 4.5 | captions, notes, dates beside headings |
| --muted | --sunken | 7.07 | 5.34 | 4.5 | captions, notes, dates beside headings |
| --muted | --code-bg | 7.80 | 5.62 | 4.5 | captions, notes, dates beside headings |
| --accent | --bg | 8.42 | 7.34 | 4.5 | links, disclosure summaries |
| --accent | --panel | 7.51 | 6.77 | 4.5 | links, disclosure summaries |
| --accent | --sunken | 7.96 | 6.96 | 4.5 | links, disclosure summaries |
| --accent | --code-bg | 8.78 | 7.32 | 4.5 | links, disclosure summaries |
| --mint-solid-hover | --bg | 10.62 | 9.59 | 4.5 | link hover |
| --mint-solid-hover | --panel | 9.48 | 8.84 | 4.5 | link hover |
| --btn-ink | --accent | 8.53 | 7.88 | 4.5 | primary button text, rest |
| --btn-ink | --mint-solid-hover | 10.75 | 10.30 | 4.5 | primary button text, hover |
| --btn-ink | --accent-pressed | 13.05 | 13.11 | 4.5 | primary button text, pressed |
| --signal | --bg | 6.88 | 5.90 | 4.5 | field error text |
| --signal | --sunken | 6.50 | 5.59 | 4.5 | field error text |
| --signal | --code-bg | 7.17 | 5.88 | 4.5 | field error text |
| --amber | --bg | 8.99 | 5.52 | 4.5 | overdue Amount on the money path |
| --amber | --panel | 8.02 | 5.09 | 4.5 | overdue Amount on the money path |
| --central-ink | --bg | 13.24 | 7.43 | 4.5 | paid Amount |
| --central-ink | --panel | 11.81 | 6.85 | 4.5 | paid Amount |
| --central-ink | --central-bg | 8.96 | 7.11 | 4.5 | paid Amount |
| --accent | --bg | 8.42 | 7.34 | 3 | focus ring |
| --accent | --panel | 7.51 | 6.77 | 3 | focus ring |
| --accent | --code-bg | 8.78 | 7.32 | 3 | focus ring |
| --control-line | --bg | 3.68 | 3.55 | 3 | edge of buttons, inputs, switches |
| --control-line | --panel | 3.28 | 3.28 | 3 | edge of buttons, inputs, switches |
| --control-line | --code-bg | 3.84 | 3.55 | 3 | edge of buttons, inputs, switches |
| --muted | --bg | 7.48 | 5.63 | 3 | status dot, ask |
| --muted | --panel | 6.67 | 5.19 | 3 | status dot, ask |
| --amber | --bg | 8.99 | 5.52 | 3 | status dot, overdue |
| --amber | --panel | 8.02 | 5.09 | 3 | status dot, overdue |
| --signal | --bg | 6.88 | 5.90 | 3 | status dot, needs a human |
| --signal | --sunken | 6.50 | 5.59 | 3 | status dot, needs a human |
| --central-ink | --panel | 11.81 | 6.85 | 3 | status dot, paid |

## Screenshot critique rounds

Captured with `npm run screenshots` (`design/screenshot.mjs`), which also fails on console errors, outside requests, missing fonts, more than one `h1`, or sideways page scroll at 360, 390, 768, 1024, 1440 and 1920.

**Round 1** (first capture): mono numbers looked larger and heavier than the Sans around them, so mono went to 0.93em; the Reading box had a radius the design system does not allow, removed; the instruction-attempt warning was a second box with a coloured stripe under the Reading, moved inside the Reading as its last line; the agreed-Amount field on every reply card made the middle column heavy, moved behind a disclosure; on phones the money strip snapped its first station flush to the screen edge (no gutter), fixed with `scroll-padding-inline`; the region heading repeated the tab name on phones, visually hidden there; the message header's label column was too wide on phones, narrowed; full-page captures drew the fixed bottom bar mid-page, so the script now grows the viewport to the page height before capturing.

**Round 2:** the Number guard refusal still used the stripe style, aligned with the warning; a pre-filled invalid Amount showed no error until blur, now judged at once; at 768 the money path cut off "Befizetve" although five stations fit at 17px, now all five show from 768 to 1023; at 1024 the Briefing table wrapped its labels and at 768 the Approval line rows broke the dot from its words, rows rebuilt as one wrapping line and the 768 columns rebalanced; `--control-line` measured 2.96 / 2.93 on `--panel`, stepped once (see Tokens added). In-browser checks then found that select-all and typing removed slot tokens in the edit state, because React's `onBeforeInput` is not the native `beforeinput`; replaced with a native listener plus a selection fallback.

**Round 3:** the Briefing table still overflowed its column at 1024 and 768 (the "Darab" column header set its width), so the count moved into the row label as a second muted line ("3 számla") and the table has two columns. Final capture clean.

# Design decisions (slice 7b: the running demo)

Decisions made while wiring the engine and the driver into the page. Items marked **confirm** need the brain or the Owner.

## What the timeline shows

- **Hidden Entry types:** `ledger-opened` and `day-started` (bookkeeping; the day heading already marks a day), `category-promoted`, `invoice-handed-over` and `overpayment-resolved` (each only restates the Decision written just above it on the same day). `model-failed` is shown only when a recorded model is in use; with the Cast-labels stand-in every message would carry one, and the footer says why. The list is `TIMELINE` in `src/ui/adapter.ts`, a Record over every Entry type, and `adapter.test.ts` also reads `src/core/ledger.ts` so a new type fails until it is placed. **confirm**
- **The latest three days first.** The whole Ledger from day −30 made the page over 11 000 px tall at day 1. The panel shows the three newest days and a quiet "Korábbi napok is (N nap)" toggle (it stays in place as "Csak az utolsó három nap", so focus is never lost). The one-Quote filter always shows that Quote's whole story. **confirm**
- **Before the demo, the owner decided, not the visitor.** Decisions and raised Proposals dated before day 0 read in the third person ("A cég vezetője jóváhagyta: …", "Javaslat került a cég vezetője elé: …"), matching the day-0 Promotion card. From day 0 on the page speaks to the visitor ("Jóváhagytad", "Javaslat vár rád").
- **"Elkészült a munka, számla készült"** replaces the separate "job done" sentence the 7a strings anticipated: the core records both in one `invoice-issued` Entry.
- **A Payment says what was still owed after it.** That Amount comes from replaying the Ledger up to the Payment through a fresh engine, so the page adds nothing up.

## The source of Readings and Wordings

- With the Cast-labels stand-in the Reading is captioned "A demó adataiban kézzel írt címke: kérdés." with the short note "Itt a modell olvasata helyett áll. Állítás, nem döntés."; the Ledger says "A demó címkéje szerint: kérdés."; messages are captioned as the built-in standard text "ebben a demóban nincs modell, amely szöveget írna"; the footer explains all of it once. The first version repeated a two-sentence explanation on every reply card (three times on day 1); it was cut to one line in round 1.
- A Reading's `asks` line is left out when it is empty (the stand-in never fills it).
- The rejected-Wording caption and the edit refusal name the problem in words per code (digit, percent, currency, discount, number word, day or month name, unknown slot, slot not allowed, unmatched brace, empty) with the text that was found, and give advice per group (numbers, slots, empty).

## Interaction

- **Buttons wait with `aria-disabled`, not `disabled`.** A disabled button drops keyboard focus to the page body; every button that can be pressed while a command runs (`src/ui/components/Action.tsx`, and the primary button) keeps focus and ignores the press instead.
- **"Következő nap" while working** reads "Telik a nap…" with `aria-busy`, keeps its colour (it is working, not unavailable) and its width: both labels share one grid cell and the hidden one keeps its space. "Lejátszás magától" / "Lejátszás leállítása" use the same trick.
- **Focus after an action:** after a Decision, the next Proposal at the same place in the list (or the heading of "Rád vár" when the list is empty); after a restart or the last day, the primary button; after "Visszaveszem", the Approval line heading. Cards and those headings take focus from code only (`tabIndex=-1`).
- **A decided Proposal closes up** over 280 ms (opacity and height, `leave` in `components.css`) instead of vanishing, so the list below it does not jump; under reduced motion it goes at once. This is motion answering the visitor's own action, alongside the one designed arrival motion.
- **Autoplay** decides as the Cast, waits 450 ms so the list visibly empties, plays the next day, then waits 1 050 ms, so about one day per 1.5 s. It stops on day 21, can be paused (after the step it is on), and a restart stops it. While it plays every other action waits.
- **The edit state** now treats the subject like the body: a one-line box with fixed slot tokens. Reminder subjects carry `{invoiceNumber}`, and editing the filled subject as plain text would have been refused by the Number guard for the invoice number's digits. Enter in the subject sends. The edit is checked 300 ms after typing stops (said politely) and again on sending (said at once).
- **A command that fails** shows a calm sentence next to what the visitor did ("Ezt most nem sikerült rögzíteni, ezért semmi nem változott. Próbáld újra."); a failed day shows under the day controls; a demo that cannot start offers "Újrapróbálom". The engine's own English message is never shown.

## Wording

- **The day-0 Promotion explains itself:** what the message is ("Ezt a levelet a rendszer akkor küldi, ha az ügyfél az árajánlatra 5 nap után sem válaszolt.", the days from the engine's Rules), who earned the run ("a demó előtti hetekben a cég vezetője 5 alkalommal hagyta jóvá … Most te döntesz."), and a Proposal raised before day 0 shows its date with "a demó előtt" instead of a negative day number.
- **The English page** says once, under the header: "The customers’ names and messages, the job titles and the signature are Hungarian demo data; the interface and the system’s own texts are in English."

## Closing summary (confirm)

- The three weeks' counts and totals (Quotes sent and won, Invoices issued, Payments) are the engine's own `totals(0, 21)` (added in the hardening slice); the page adds no Amounts anywhere, and `src/ui/no-arithmetic.test.ts` scans the page's sources so it stays that way.
- "Még kintlévő számla" became two rows taken straight from the engine's money path, "Kintlévő számla, még határidőn belül" and "Lejárt számla, ki nem fizetett rész", so no Amounts are added for it.

## Layout fixes

- In the Ledger column a sent message's header stacks the label above the value, so an e-mail address is not broken mid-word.
- Row labels in the figures tables may wrap: on the English page at 1024 px "Unpaid invoices" beside "HUF 5,896,573" pushed the Amount 14 px out of the column.

## Screenshot critique rounds (slice 7b)

Captured with `npm run screenshots`, which now drives the real page: day 0, day 1, a refused edit, the hostile Reply, an agreed-Amount preview, the Ledger filtered to one Quote with a message open, and the closing summary after autoplay. It fails on console errors, outside requests, lost values in the text, text overflowing its box, or sideways scroll at 360 to 1920.

**Round 1:** the Ledger made the page 11 328 px tall at day 1 (three-day view added); the day-0 Promotion was faded by the arrival motion although nothing had arrived yet (fixed in the adapter, with a test); "Korábbi napok is (26nap)" lost its space inside the flex button (wrapped in one span); before-demo Decisions said "Jóváhagytad" (third-person forms added, with tests); the Cast-labels note repeated on every reply card (shortened); the Ledger capture included the column's stretched empty height (captures the panel now).

**Round 2:** an e-mail address in a sent message broke mid-word in the narrow Ledger column (header stacks there). A text-overflow check was added to the browser checks and proved by forcing an overflow.

**Round 3:** the new check found the English Briefing overflowing by 14 px at 1024 (labels may wrap). Final capture clean.

# Design decisions (hardening slice)

Changes made while running the page through the measured quality gate (`design/quality/`). Items marked **confirm** need the brain or the Owner.

## Loading and type

- **Two fonts preloaded:** Plex Sans 400 and 600, Latin. They set the first screen's body text (the largest paint is the day-0 sentence under the header) and its headings. The other five files load when used, as before.
- **Metric-matched fallbacks** (`'Plex Sans Fallback'`, `'Plex Mono Fallback'` in `fonts.css`, second in each stack): while a Plex file is on its way, text is set in local Arial (bold for 600) or Courier New scaled to Plex's measured width and line metrics, so the swap moves nothing. Measured with `design/measure.mjs` on a slowed phone: layout shift on `en.html` went from 0.020 to 0.000. The fallbacks the design system names still follow for a system without those fonts. **confirm** (a stack the design system did not list) *Resolved 2026-11-30: recorded in the design system, "Type".*
- **Breakpoints in `em`, not `px`** (same widths at the default 16px). A visitor whose browser text size is 200 percent now gets the layout for that text, not a desktop layout with doubled text that cut the money path's Amounts off.

## Interaction

- **A double click presses once.** Every button that changes something ignores the second click of a multi-click (`isRepeatClick` in `Action.tsx`; the editor's send button cancels that submit). Measured before the fix with the new e2e pass: a double click on "Következő nap" moved two days, and a double click on a verdict decided the Proposal that moved up under the pointer too. A keyboard press always counts.
- **The edit state takes focus.** Pressing "Szerkesztem" puts the caret at the end of the message (the button that had focus is gone); Escape leaves the edit state like "Mégsem" and returns focus to "Szerkesztem".
- **English "Take it back" button:** its accessible name now starts with its visible text ("Take it back to asking first: …", WCAG 2.5.3); Lighthouse flagged the old "Take back to asking first: …".

## Head and edge states

- `<title>` and description were already there. Added: Open Graph title, description, type, locale and a 1200 by 630 image per language (`public/og-image.png`, `public/og-image-en.png`), captured by `design/og-image.mjs` from the running demo on day 10 (played the Cast's way to day 9, then day 10 by hand, so a counter-offer is waiting); `twitter:card`; an SVG favicon of the money path's dots (the missing favicon was the one console error Lighthouse found). No canonical link: the folder works under any path. **confirm**: Open Graph readers want an absolute image URL; Vite writes `./og-image.png`, which works only for readers that resolve it against the page. Once the demo's address on the site is fixed, the two `og:image` lines can carry it. *Resolved 2026-11-30:* the address is `https://arpaddemeter.com/demo/quote-to-cash/` (the Owner's choice), defined once in `src/ui/site.ts`; the build resolves each page's `og:image` against it, and every other path stays relative (the design system's "Constraints from the site").
- **Without JavaScript** the page says so in one sentence in its language (`noscript`, styled by `.noscript` in `base.css`: the page's font, colours and reading width).

## Last pass

- **Removed: the amber dot before "Ebből lejárt" in the Briefing.** The label already says overdue, the money path above marks overdue in amber, and the dot indented the label off the column of "Kintlévő számla" above it.

# Design decisions (landing sections slice, 2026-11-26)

The page around the demo, from `docs/landing-copy.md`. Items marked **confirm** need the brain or the Owner.

## Structure

- **The page is written as static HTML at build time.** `src/ui/prerender.tsx` renders the navigation, every section and the footer into `index.html` and `en.html` (a Vite plugin in `vite.config.ts`); the running page replaces it with the same markup and the demo. Without JavaScript the whole page reads and its links jump; in the demo's place stands the one sentence that used to be the whole page. The first paint needs no script. Only the build imports `prerender.tsx`; the page bundle still reaches only `react` and `react-dom/client`.
- **One `h1`: the hero's title.** The company name in the demo's header is no longer a heading (it was the page's `h1`). The demo's regions keep their `h2`, so under "Próbáld ki" they sit beside the section heading rather than under it. **confirm** (the alternative is to shift every heading in the demo down a level).
- **The language and theme switches moved into the page's bar.** The demo's header keeps the company, the day and its buttons.

## The bar and the demo header

- **Sticky bar, one row from 1280px**, two rows below (brand and switches, then the links); on a phone the links are a strip that scrolls sideways, edge to edge, 44px tall, the active one kept in view. The active section is marked by `aria-current="location"` and a 2px accent rule under the link, not by colour alone.
- **The demo's day bar sticks under the page's bar from 768px**, for as long as the demo is on screen, so "Következő nap" stays in reach while the visitor works through the proposals. The demo's `<header>` gives up its box (`display: contents`) so the bar's sticky range is the whole demo. Bar padding went from 24 to 16px to keep the two bars low.
- **On a phone the next-day button is at the bottom of the screen only while the demo is on screen** (`data-demo-view` on `<html>`, set from the scroll position). Elsewhere it sits in the header, so a visitor reading the introduction is not offered a button for a demo they cannot see. The back-to-top button moves up above it while it shows.
- **A short window (under 30em high) does not stick** the bar or the day bar, so a zoomed page or a phone held sideways keeps its height for content. **confirm** (the copy says sticky on every width; this is by height).

## Type and colour

- **Added sizes:** the hero title `clamp(2.125rem, ..., 3.75rem)`, section headings `clamp(1.625rem, ..., 2.25rem)`, the two figures `clamp(2.75rem, ..., 4.25rem)`. Everything else is on the existing scale. No new colours.
- **The two survey figures are set in Plex Mono**, as the copy asks, although mono otherwise means "a number the code owns". **confirm**.
- **The day hints ("1. nap:") are in mono**, the same face as the day counter they refer to.
- **The comparison's own row** ("Ez a rendszer") is marked by its name in the heading cell, a 3px accent rule and the panel background.
- **Table or cards by the comparison's own width** (a container query in `em`): a table from 60em, two columns of cards from 36em, one column below. At 200 percent text the cards come sooner.

# Design decisions (landing redesign, block 1, 2026-11-27)

The hero, the problem and How it works, rebuilt in the layout language of design/DESIGN_SYSTEM.md, "The landing around the demo". The solution section is merged into How it works.

## Tokens

- **Added:** `--t-display`, `--t-h2` (replaces the 26 to 36px one), `--t-h3`, `--t-quote` (for block 2's demo cases) and `--section-rhythm` in `landing.css`; `--s-64`, `--s-96`, `--s-128` in `tokens.css`. `--t-hero` and `--section-space` are gone; this supersedes the 2026-11-26 sizes for the hero title and the section headings. `--t-figure` stays.
- **The section rhythm and the new `--t-h2` apply to every section of the page**, so the demo, alternatives, why-us and getting-started sections inherit them before block 2 rebuilds them.
- **`--radius-node: 6px`** for the diagram's nodes and the paid station, the one exception to "nothing else is rounded" (block 2's demo cases use it too). The legend's swatches keep the tile's 4px.

## Headings

- **No line ends in an article, and a two-sentence heading breaks between its sentences.** `headingPhrases` (`landing.ts`) joins "a", "az", "an", "the" to the next word with a no-break space and sets each sentence as an inline-block phrase. Measured: `text-wrap: balance` broke "A program számol, az | MI fogalmaz" at every width, "The quote goes | out." and "No quote slips away. No | overdue invoice". Only spaces change; the words are the copy's.
- **The hero title wraps with `pretty`, the section headings with `balance`:** in four lines on a phone, balance left "számla nem" alone in the middle of the title.

## The problem

- **The figures stand on the column row's grid from 768px**, each under a column's text, instead of two halves of the row: the second figure no longer starts in the middle of the page.
- **The comma of "14,5%" is closed up** (`.stat__sep`, -0.17em each side): in Plex Mono it took a whole digit's cell and opened a gap inside the number.

## How it works

- **The gap between two stations belongs to the column before it** (four columns of node plus gap, then one of node): the connector after a station runs to the next one inside its own box, so the page's check for text wider than its box stays strict. The vertical connector's box is as wide as its arrowhead, the line drawn down its middle.
- **The never list:** the sub-heading in `--t-h3`; the test line under it at 17px in `--soft`, since it explains; the items at 17px (they were 15).
- **The section lead is 20px** (the design system's lead) in How it works only; the demo's and the alternatives' leads stay 17px until block 2.

# Design decisions (landing redesign, block 2, 2026-11-27)

Examples, Why this and Contact, the navigation of seven sections, and the readability rules on the whole landing. Items marked **confirm** need the brain or the Owner.

## Structure

- **Seven sections:** `problem`, `how-it-works`, `examples`, `demo`, `alternatives`, `why-us`, `contact`. `getting-started`, its strings, styles and tests are gone; so are the why-us cards (`TitledText`, `.points`) and the why-us link to the demo.
- **A demo case is `li > figure`:** the customer's words a `blockquote`, then "Mit tett a rendszer:" and what the system did, and the meta line as the `figcaption`. A screen reader gets a list of three figures, each named by its meta line ("Demóadat · 3. nap"), the words read as a quote.
- **The problem and Why this share one column row** (`ColumnRow`); four columns get `.cols--four`.

## Layout

- **Demo cases stacked below 1024px**, as the brief and "Approved changes" 5 say; the style tile had two cases side by side from 768px.
- **Why this two by two from 768px:** a hairline across between the two rows and the vertical hairline through both, so they cross in the middle; each row keeps the row of three's subgrid, so its meta lines align.
- **The opening quotation mark hangs** in the case's padding by 0.46em. Measured in the browser at the quote size: „ and “ are both 0.465em wide in Plex Sans, so one rule serves both pages.

## Readability

- **Every section lead is 20px** (`.landing__lead`, 60ch); this supersedes the block 1 line above, and How it works lost its own override.
- **Day hints 17px**, their width (72ch) unchanged, since the brief asks for the size only. **confirm** (the readability rules say prose at most 60ch).
- **Comparison:** table 16px with 14px column heads, the offer's kind 14px; cards 17px with 14px labels; the sources line 14px. Nothing on the landing is under 14px now.
- **The a11y readability check covers the whole landing:** the bar, the seven sections, the demo's introduction and the back-to-top button (the demo and the footer are not the landing). The table's 16px is its one exception; the bar, the meta lines, the case label and the hints' "1. nap:" count as labels (the mono day sits at 0.93em of 17px, 15.8px).
- **At 200 percent text on a 360px phone** a long word in a quote or a card pushed the page sideways. The cases' column and panel and the comparison's card grids may now shrink below their longest word, which then breaks. The a11y 200 percent check gained 360px.

## Tokens

- **`--t-quote` and `--radius-node`** are used by the demo cases. **`--s-96` and `--s-128` are removed:** nothing on the page used them and block 2 has no place the spec names for them; the design system still lists them, so they come back with their first use.

## Copy

- **"can’t" in the English Q-23 quote** has the page's typographic apostrophe; the copy doc has a straight one.
- **The Why this meta lines name the demo's labels by their words**, two of them in lower case as the copy writes them: "a pénz útja" / "the money path" and "reggeli összefoglaló" / "morning briefing" (the demo's headings are "A pénz útja", "Reggeli összefoglaló", "The money path", "Morning briefing"); "Mi megy magától?" / "What goes alone?" keeps its capital, as the demo writes it. **confirm**

# Quality gate (landing redesign, 2026-11-27)

The three fixes the Owner approved, then the measured gate on the built pages. Items marked **confirm** need the brain or the Owner.

## Fixes

- **Only the Demo day's digits are mono** in the meta lines ("A demóban: 2. nap", "Demóadat · 3. nap"): the ordinal's period stays in the sans, since in Plex Mono it took a whole digit cell and read "3 . nap". `monoNumbers` sets digits only; English ("day 3") is unchanged. The day hints ("1. nap:") are not meta lines and stay as they were.
- **Footer heading** "A demó mögött" / "Behind the demo"; it no longer repeats the How it works nav label.
- **Day hints at most 60ch**, still 17px; this settles the block 2 **confirm**. `design/a11y.mjs` now measures it (612px = 60ch at 1440; the old 72ch measured 734px and failed).

## Measured

`npm test` 52 files, 1268 tests; both typechecks clean; `npm run e2e` 199 actions, passed; `node design/a11y.mjs` 152 checks, passed.

Lighthouse 13.6.0 (`npm run quality`, 3 runs, median by performance, no compression, simulated throttling):

| Page | Form factor | Performance (runs) | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|---|
| index.html | mobile | 79 (78, 79, 97) | 100 | 100 | 100 | 5.55 s | 0 | 115 ms |
| index.html | desktop | 98 (98, 98, 98) | 100 | 100 | 100 | 0.87 s | 0 | 1 ms |
| en.html | mobile | 80 (78, 80, 98) | 100 | 100 | 100 | 5.24 s | 0 | 106 ms |
| en.html | desktop | 99 (99, 99, 99) | 100 | 100 | 100 | 1.00 s | 0 | 1 ms |

**Mobile misses the target (performance 90, LCP under 2.5 s).** The cause, measured: `main.tsx` mounts with `createRoot`, which throws away the prerendered landing and builds it again. The hero (the LCP element: the `h1` in Hungarian, the lead in English) is then painted a second time, after the 572 KiB of JavaScript (uncompressed) has run. Probed the way Lighthouse traces (unthrottled, its 412px phone), the LCP entry belonged to React's new node in 6 of 6 runs, and in 5 of them it came after the first paint. Lantern (`LargestContentfulPaint.js`) reuses the first-paint estimate only when LCP equals FCP for a text paint. Otherwise it counts every script that ran before the LCP, so the bundle's download lands in the mobile LCP. The one fast run in each set (97, 98) is the run where LCP equalled FCP. The visitor does not see this: in Chromium on a slowed phone (150 ms, 1.6 Mbit/s, CPU x4), LCP is the prerendered hero at 1.42 to 1.48 s, and React's rebuild emits no new entry. It arrived with the prerender of 2026-11-26 (the gate before it, on 2026-11-24, measured mobile 98 and LCP 0.90 s). Checked beside the gate, in the scratchpad only: Lighthouse with `--gzip` brings mobile to 92 to 99 but LCP is still 2.69 to 2.91 s in the slow runs; with devtools throttling LCP equals FCP at 2.82 to 2.96 s, TBT 692 to 827 ms.

**Not fixed: outside the landing's CSS, markup and page head.** Proposed: `hydrateRoot` in `main.tsx`, so React adopts the prerendered nodes instead of replacing them. That needs the prerender to match the client's first render exactly (today it renders with `interactive: false`, without the skip link, the theme switch and back to top), and the host to serve the build compressed. **confirm**

SEO, checked on the built `index.html` and `en.html` and in the running page: one `h1` each; no skipped heading level (31 headings static, 36 running); `title`, `description`, `og:title`, `og:description` and `og:image` present; `lang` is `hu` and `en`. `og:image` is still relative (`./og-image.png`), the open point of the hardening slice. *(2026-11-30: now absolute, under the live address; see "Head and edge states".)*

`npm run quality` rewrites the eight tracked reports `design/quality/lighthouse-{index,en}-{mobile,desktop}.report.{json,html}`; git does not ignore them.

# Final slice (landing redesign, 2026-11-27)

The mobile load fix the quality gate proposed, and the six design fixes from its critique. This supersedes the 2026-11-26 line "the running page replaces it with the same markup", the hardening slice's "Two fonts preloaded: Plex Sans 400 and 600", and the quality gate's "The day hints are not meta lines and stay as they were".

## Hydration

- **The static HTML is the running page's own first render.** `Root` (`App.tsx`) is the one element both use: `prerender.tsx` renders it with `renderToString` (its markers between adjacent texts are what hydration matches; `renderToStaticMarkup` cannot be hydrated), and `main.tsx` hands it to `hydrateRoot`, so React adopts the nodes the visitor already sees instead of painting the page again. `LandingPage` lost its `interactive` switch: the static HTML now has the skip link, the theme switch and the back-to-top button (with `hidden`), like the first render.
- **The first render reads nothing from the browser.** It renders the default theme (the switch unchecked) and, in the demo's place, the no-JavaScript sentence in a `noscript`. After mount (effects): the stored theme reaches the switch; the demo slot shows the loading line, then the demo; the measured bar height (`--nav-h`), the active section, back to top and `data-demo-view` follow as before. The theme attribute on `<html>` is still set before the first paint by `public/theme-init.js`, and the switch's knob now also follows that attribute in CSS, so a light-theme visitor sees neither a dark flash nor a knob that jumps when the page starts. `prerender.test.ts` renders the first pass again with a browser that holds a stored light theme, a section address and a scrolled page, and expects the same markup.
- **The demo is not a separate island.** It renders after mount in the same tree. Nothing of it is in the static HTML except the `noscript`, so there is nothing of it to hydrate, and its behaviour is unchanged. A second root would have split the theme and the page position between two trees for no gain.
- **Without JavaScript** the head hides the theme switch and the skip link (`<noscript><style>`, inline style is allowed by the policy; `!important`, since the stylesheet after it gives the switch a display of its own). Back to top keeps its `hidden`.
- **Fixed on the way:** `demoReady` was `page !== null`, but the session's page is `undefined` until the demo starts, so it was true from the first render. With hydration, the session's updates (rendered at sync priority through `useSyncExternalStore`) came before the mount's, and a visitor arriving at `en.html#alternatives` was scrolled before the demo grew above the section. It is now "mounted and the page exists"; e2e's arrival check caught it.
- **Checked in the browser** (`design/e2e.mjs`): the hero's `h1` is caught by a MutationObserver as the parser inserts it, before the bundle runs, and after hydration it must be the same node, owned by React, in both languages, both themes, at 390 and 1440, with layout shift under 0.001. The same four pages again on a development build (`NODE_ENV=development`), whose React reports on the console any attribute that differs between the static HTML and the first render, which the production build adopts in silence. Proved by building once with `createRoot`: the check saw a new `h1`.

## Fonts

- **Preloaded: Plex Sans 400 and 500** (was 400 and 600). Since block 1 the hero title, the section headings and the navigation are 500; 600 sets only the brand on the first screen. Measured: with the eyebrow gone the problem section starts at the fold of a 900px-high window, its heading wraps to two lines in the metric-matched fallback and to one in Plex 500, so the font's arrival moved the column row into view: layout shift 0.003 at 1440 by 900, 0.005 at 1280 by 900, 0.006 at 1350 by 940 (Lighthouse's desktop window). With 500 preloaded: 0 in 8 of 8 loads at each, and at 390, 412, 768, 1024 and 1920.

## Design fixes

1. **Day hints:** only the digits mono (`monoNumbers`), "nap:", "Day" and the punctuation in the sans at 500, the mono's one weight.
2. **Back to top at the end of the page:** the footer keeps the button's room under its last row (its distance from the bottom, `max(44px, 2.75rem)` for its height, plus 16px). `--back-to-top-bottom` and `--back-to-top-room` in `landing.css`. Checked in e2e at 360, 768, 1024, 1440 and 1920 in both languages: scrolled to the end, the button's box meets no link and no line of text in the footer.
3. **Flow diagram horizontal from 1280px** (80em); the e2e flow check now runs at 1920, 1440, 1280, 1279, 1024, 768, 390 and 360.
4. **How it works below 1280px:** the vertical list's nodes run to the full content width (the 40rem cap is gone; at 768 they ended 64px short); the legend is one key per line below 1280px and one line of three from 1280px. e2e checks both: never one key alone under a full line.
5. **Problem figures:** captions in `--soft`; from 768px a row of two of their own, split by a hairline with the column row's 32px each side.
6. **Hero eyebrow removed:** the string, the markup, the style and the a11y label selector. The title opens the hero; the brand stays in the bar.

## Measured

`npm test` 52 files, 1275 tests; both typechecks clean; `npm run e2e` 227 actions, passed; `node design/a11y.mjs` 152 checks, passed.

Lighthouse 13.6.0 (`npm run quality`, 3 runs, median by performance, no compression, simulated throttling; each run's value in brackets, in run order):

| Page | Form factor | Performance (runs) | Accessibility | Best practices | SEO | LCP (runs) | CLS | TBT (runs) |
|---|---|---|---|---|---|---|---|---|
| index.html | mobile | 98 (96, 99, 98) | 100 | 100 | 100 | 1.21 s (1.20, 1.21, 1.21) | 0 | 151 ms (201, 133, 151) |
| index.html | desktop | 100 (100, 98, 100) | 100 | 100 | 100 | 0.28 s (0.28, 0.87, 0.28) | 0 | 5 ms (5, 5, 3) |
| en.html | mobile | 97 (97, 99, 97) | 100 | 100 | 100 | 1.20 s (1.20, 1.20, 1.20) | 0 | 185 ms (196, 122, 185) |
| en.html | desktop | 100 (100, 98, 100) | 100 | 100 | 100 | 0.28 s (0.28, 0.87, 0.28) | 0 | 14 ms (14, 4, 4) |

Mobile was 79 and 80 with LCP 5.55 and 5.24 s at the quality gate. `quality.mjs` now prints TBT and each run's LCP and TBT. Without compression, as before; the host compresses.
