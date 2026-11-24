# Design system for the demo page

The demo is a sibling of the Owner's site (arpaddemeter.com) and of the dispatch demo already linked from it. It does not get a look of its own. Every token below was copied from the site's stylesheet on 2026-11-24 unless marked "added"; where the site had no value for something an application screen needs, the added value follows the site's habits (hairlines, small radii, no decorative shadow).

Brand in five words: precise, calm, expert, evidence-first, plain-spoken. Not: playful, hyped, glossy.

## Colour

Dark is the site's default theme; light is switched with `data-theme="light"` on `<html>`. Use the same attribute and the same variable names so the page can be dropped into the site.

| Role | Variable | Dark | Light |
|---|---|---|---|
| Page background | `--bg` | `#11181c` | `#f7f7f3` |
| Panel | `--panel` | `#18232a` | `#eeeee8` |
| Sunken area | `--sunken` | `#141e23` | `#f1f1ec` |
| Text | `--text` | `#e4eaec` | `#1b2a31` |
| Secondary text | `--soft` | `#c3cfd4` | `#33434a` |
| Muted text | `--muted` | `#9aaab1` | `#56656c` |
| Hairline | `--line` | `#2b3840` | `#d3d6cf` |
| Accent, links, primary button | `--accent` | `#86b9d0` | `#24576e` |
| Primary button hover | `--mint-solid-hover` | `#a7cddf` | `#1b4558` |
| Text on primary button | `--btn-ink` | `#0e171b` | `#ffffff` |
| Needs a human, warnings | `--signal` | `#e08a73` | `#9c4535` |
| Waiting, overdue | `--amber` | `#d9b26a` | `#8a5a00` |
| Done, paid | `--central-ink` on `--central-bg` with `--central-line` | `#a2edca` / `#203b30` / `#447962` | `#0f5c43` / `#e4f6ed` / `#7ec8a6` |
| Code and message text background | `--code-bg` | `#0d1318` | `#f4f7f8` |

Colour carries meaning in exactly three places: accent for what the visitor can press, signal for what needs a human, the paid green for money that arrived. Everything else is text on background with hairlines. No gradients.

The builder measures every text and background pair for WCAG AA in both themes and reports the ratios; a pair that fails gets a darker or lighter step of the same hue, noted in `design/DECISIONS.md`.

## Type

- **Plex Sans** (400, 500, 600) for everything, **Plex Mono** (500) only for what code inserted or computed: Amounts, dates, invoice numbers, message keys, the Demo day. That split is the page's one typographic idea: mono means "a number the code owns".
- The font files are the site's own, copied into `public/fonts/`. Use the site's `@font-face` rules with `font-display: swap` and the same family names (`'Plex Sans'`, `'Plex Mono'`), with the fallbacks `system-ui, -apple-system, 'Segoe UI', Arial, sans-serif` and `ui-monospace, Consolas, monospace`. No external font service.
- Scale (added; the site's body is 17px with line-height 1.6): 13, 14, 15, 17, 20, 26 px. Body 15 in dense lists and 17 in reading text, line-height 1.5 to 1.6. Headings 600, labels 500. One `h1`. Line length under 75 characters in message bodies.
- Sentence case everywhere. The site's small uppercase eyebrow style is not used inside the application.

## Space and layout

- Spacing scale (added): 4, 8, 12, 16, 24, 32, 48 px.
- Content max width 1424px with 32px gutters (the site's `--max` and `.wrap`), 16px gutters under 560px.
- Breakpoints to design and screenshot: 390, 768, 1024, 1440.

## Borders, radius, shadow

- Hairline `1px solid var(--line)` separates regions. Panels are separated by lines and background steps, not by cards floating on shadows.
- Radius: 3px for buttons, inputs and message boxes (the site's button), 6px for the language switch, 999px only for the theme switch and status dots. Nothing else is rounded.
- No box shadow.

## Motion

One designed moment: when the Demo day advances, new rows in the Ledger and new Proposals appear with a short fade and 4px rise, staggered slightly, so the visitor sees what the day brought. Nothing else animates. Under `prefers-reduced-motion: reduce` there is no motion at all.

## Components

- **Primary button** (the site's `.button`): background `--accent`, text `--btn-ink`, padding 12px 20px, radius 3px, 16px, weight 500, hover `--mint-solid-hover`, transition background 0.2s. One primary button per view: "next day" in the header; inside a Proposal the approving action.
- **Quiet button** (added): transparent, 1px `--line`, text `--text`, same size and radius; hover border `--accent`.
- **Danger is not red.** Rejecting uses the quiet button; the label carries the meaning.
- **Focus**: `outline: 3px solid var(--accent); outline-offset: 3px` on every interactive element (the site's rule).
- **Status**: a 6px dot before muted text (the site's status badge), dot colour by meaning. No filled pills.
- **Language switch** and **theme switch**: the site's, same sizes (`.lang-switch`, `.theme-switch`).
- **Message box**: `--code-bg` background, 1px `--line`, radius 3px, Plex Sans for the words, Plex Mono with a dotted underline for every filled slot, with a text alternative that says the value came from the Ledger.
- **Tables**: hairline rows, no zebra, numbers right-aligned in mono.

## Constraints from the site

- No third-party requests, no cookies, no analytics. The existing demo ships this policy and the new one must too: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'`, plus `<meta name="referrer" content="no-referrer">`.
- All asset paths relative, so the built folder works under any path of the site.
- Hungarian at `index.html`, English at `en.html`, like the existing demo; the in-page switch moves between them or switches in place.
