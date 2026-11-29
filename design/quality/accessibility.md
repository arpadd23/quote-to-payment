# Accessibility pass (hardening slice, 2026-11-24)

The built page, served under a sub-path, Hungarian and English, in Playwright's Chromium. Most rows are automated in `design/a11y.mjs`, which writes each run's full output, its number of checks included, to `a11y-run.txt` beside this file; double clicks, reload, back and language switch are in `design/e2e.mjs`, whose run is `e2e-run.txt` beside this file; contrast in `design/contrast.mjs`. Lighthouse's accessibility audit (axe) is in the reports beside this file. The table records the pass of 2026-11-24; the page has grown since (the landing around the demo), so where a count in it differs from the run file, the run file is today's.

| What was checked | How | Result |
|---|---|---|
| Every action reachable by keyboard, in a sensible order | Tab from the top of day 1 at 1440 (hu, en) and 390 (hu); every visible control counted against the controls reached; no positive `tabindex` | Pass: 31 of 31 controls, in document order: skip link, language, theme, day controls, Briefing, Proposals, Ledger, footer |
| Every action operable by keyboard | Promotion with Enter, "Következő nap" with Space, a send with Enter, the agreed-Amount disclosure, field and "Megnyertük" by keyboard; phone tabs with arrows, Home, End | Pass |
| Edit state by keyboard, including leaving it | Enter on "Szerkesztem", type, Escape; again, Shift+Tab to the subject, Enter sends | **Fixed.** Before: focus fell to the page when the edit opened (its button is replaced) and Escape did nothing. Now the caret goes to the end of the message, Escape leaves like "Mégsem" and focus returns to "Szerkesztem" |
| Visible focus everywhere | Computed outline of every element reached by Tab; the skip link reached by the first Tab | Pass: 3px accent ring on every stop |
| Headings in order, one `h1` | DOM scan on day 0 and day 1, both pages, desktop and phone | Pass: one `h1` (the company), no skipped level |
| Landmarks | DOM scan | Pass: header, one `main`, footer, language `nav`, named groups for settings and day controls |
| Form fields and controls labelled | Chromium's accessibility tree: every button, link, textbox, combobox, switch, tab, region, form and article must have a name | Pass. `<details>` is exposed as an unnamed group by Chromium; its `summary` names the disclosure, so it is not counted |
| Accessible name contains the visible label (2.5.3) | Lighthouse | **Fixed.** English "Take it back" had the name "Take back to asking first: …"; now "Take it back to asking first: …" |
| Live region says a new day and new Proposals once | MutationObserver on `role=status` over three days with a Decision in between | Pass: one sentence per day ("10. nap: nincs új javaslat.", "11. nap: 1 új javaslat vár rád.", …), nothing repeated by Decisions |
| Status never by colour alone | Every `.dot` must be `aria-hidden` and sit in a row or station with words | Pass: 10 dots, all beside words. One dot removed in the last pass (overdue row of the Briefing) |
| Text resized to 200% without loss | Browser default text size set to 32px through Chromium's font settings, at 1280 and 390 px, both pages; and 1280 at 200% zoom (640 CSS px); checked for sideways scroll and any text wider than its box | **Fixed.** Before: at 1280 the money path's Amounts overflowed by 129px and the Briefing by 87px; at 390 the agreed-Amount field overflowed by 26px. Breakpoints are now in `em`, so larger text gets the narrower layout, and the field is never wider than its card. Now pass |
| Contrast for anything added | `node design/contrast.mjs` | Pass: lowest text ratio dark 6.50, light 5.09, no failures. Added since: the `noscript` sentence (`--text` on `--bg`, 14.75 / 13.75) and the favicon (not text) |
| A double click does nothing twice | `design/e2e.mjs`, every kind of action double-clicked | **Fixed.** Before: a double click on "Következő nap" moved two days, and on a verdict also decided the Proposal that moved up under the pointer. Now the second click of a multi-click is ignored on every button that changes something |
| Without JavaScript | Both pages with JavaScript off | Pass: one sentence in the page's language, the page's font and background |

## Not checked here

- How a screen reader actually voices the page (NVDA, VoiceOver). The names, roles and live-region text above are what a screen reader receives; listening to it needs a person.
- Firefox and Safari. Every check ran in Chromium only.
- Touch target size was not measured per element.
