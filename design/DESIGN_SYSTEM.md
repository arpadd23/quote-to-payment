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

Colour carries meaning in exactly three places: accent for what the visitor can press, signal for what needs a human, the paid green for money that arrived. Everything else is text on background with hairlines. Nothing blends two colours; below 1280px the flow diagram's connectors draw their 1px line with a one-colour `linear-gradient`, the page's only one.

The builder measures every text and background pair for WCAG AA in both themes and reports the ratios; a pair that fails gets a darker or lighter step of the same hue, noted in `design/DECISIONS.md`.

## Type

- **Plex Sans** (400, 500, 600) for everything, **Plex Mono** (500) only for what code inserted or computed: Amounts, dates, invoice numbers, message keys, the Demo day. That split is the page's one typographic idea: mono means "a number the code owns".
- The font files are the site's own, copied into `public/fonts/`. Use the site's `@font-face` rules with `font-display: swap` and the same family names (`'Plex Sans'`, `'Plex Mono'`), with the fallbacks `system-ui, -apple-system, 'Segoe UI', Arial, sans-serif` and `ui-monospace, Consolas, monospace`. No external font service.
- **Metric-matched fallbacks**, second in each stack (`--font-sans`, `--font-mono` in `tokens.css`): while a Plex file is on its way, `'Plex Sans Fallback'` sets text in a local Arial, Helvetica, Liberation Sans or Arimo (their bold faces for 600), and `'Plex Mono Fallback'` in a local Courier New, Liberation Mono or Cousine, each scaled to Plex's width and line metrics in `fonts.css`, so the swap to Plex moves nothing. The fallbacks above still follow for a system without those fonts.
- Scale (added; the site's body is 17px with line-height 1.6): 13, 14, 15, 17, 20, 26 px. Body 15 in dense lists and 17 in reading text, line-height 1.5 to 1.6. Headings 600, labels 500. One `h1`. Line length under 75 characters in message bodies.
- Sentence case everywhere. The site's small uppercase eyebrow style is not used inside the application.

## Space and layout

- Spacing scale (added): 4, 8, 12, 16, 24, 32, 48 px.
- Content max width 1424px with 32px gutters (the site's `--max` and `.wrap`), 16px gutters under 560px.
- Breakpoints to design and screenshot: 390, 768, 1024, 1440.

## Borders, radius, shadow

- Hairline `1px solid var(--line)` separates regions. Panels are separated by lines and background steps, not by cards floating on shadows.
- Radius: 3px for buttons, inputs and message boxes (the site's button), 6px for the language switch, 999px only for the theme switch and status dots. On the landing also: 6px (`--radius-node`) for the flow diagram's nodes (the paid station's box among them) and the demo cases, 4px for the diagram legend's swatches, and 999px for the diagram's station markers. Nothing else is rounded.
- Nothing casts a shadow: `box-shadow` draws only solid rings, the 1px inset ring of a hollow status dot and a 4px ring in the panel colour that clears the money path's track around its station dots.

## Motion

One designed moment: when the Demo day advances, new rows in the Ledger and new Proposals appear with a short fade and 4px rise, staggered slightly, so the visitor sees what the day brought. The one other motion answers the visitor's own action: a decided Proposal closes up over 280 ms (opacity and height, ease-in; `leave` in `components.css`) instead of vanishing, so the list below it does not jump. Apart from the buttons' 0.2s colour change on hover (Components) and the smooth scroll of the landing's in-page links (navigation, brand, hero buttons, back to top), nothing else animates. Under `prefers-reduced-motion: reduce` there is no motion at all.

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
- All asset paths relative, so the built folder works under any path of the site. The one absolute address is each page's `og:image`, since a link preview reader needs the whole address: the build resolves it against the live demo's address in `src/ui/site.ts` (2026-11-30).
- Hungarian at `index.html`, English at `en.html`, like the existing demo; the in-page switch moves between them or switches in place.

## The landing around the demo (2026-11-27, approved by the Owner)

Approved on 2026-11-27 from the style tile (`design/style-tile/`): flow diagram option **A**, with four fixes. The fixes and the builder's measured adjustments are folded into the text below and listed under "Approved changes" at the end of this section.

Decided by the Owner on 2026-11-27, from three reference screenshots of a dark product site (large headings, columns split by hairlines, a flow diagram of nodes and connector lines, two quote cards):

- The colours and fonts above stay; the page stays a sibling of the portfolio. Only the layout language of the references is taken over.
- The quote cards become **demo cases**: a real customer reply from the demo and what the system did with it, marked as demo data. No invented testimonial, logo or figure.
- Scope: the sections around the demo. The demo itself (money path, proposals, ledger) keeps its structure and only shares the tokens.
- The contact button goes to the portfolio site. No email address on the page.
- **Readability first, short explanations.** The Owner's words: "magas olvashatóság, érthetőség, felhasználóbarát, nem túl hosszú magyarázatok".

### Readability rules (these win over everything below)

- Reading text is at least 17px; the hero lead 20px. The one exception is the comparison table, at 16px (five columns of short phrases; its phone cards are 17px).
- Only labels, sources and meta lines may go down to 14px:
  - the header bar (its links and the language switch);
  - buttons, back to top among them;
  - the comparison table's column heads, and the same labels on its phone cards;
  - the offer's kind;
  - the demo cases' labels;
  - the day hints' day label;
  - the flow diagram's actor labels (in a node, and the lanes' names);
  - sources and meta lines.

  Nothing under 14px on the landing. `design/a11y.mjs` measures these rules; this list is its list of labels, which get the 14px floor.
- Explanations are in `--text` or `--soft`. `--muted` is for labels, sources and meta lines only, never for a sentence the visitor has to understand.
- Line length: prose at most 60ch, text inside a column at most 36ch.
- Length budget: a heading at most 8 words and it states the answer, not the topic; a section lead one sentence, at most 20 words; a column or card body at most 2 sentences, at most 30 words. Detail that does not fit goes to the demo or the repo docs.
- Every section answers one question a business owner would ask. If two sections answer the same question, one goes.

### Type (added for the landing)

| Token | Size | Weight | Line height | Tracking | Use |
|---|---|---|---|---|---|
| `--t-display` | clamp 40 to 72px | 500 | 1.04 | -0.025em | the hero title, once |
| `--t-h2` | clamp 32 to 48px | 500 | 1.1 | -0.02em | section headings |
| `--t-h3` | clamp 20 to 24px | 500 | 1.25 | -0.01em | column titles, diagram station names |
| `--t-quote` | clamp 24 to 34px | 400 | 1.3 | -0.01em | the customer's words in a demo case |

Weight 500, not 600, at large sizes: 600 looks heavy above 40px, and the references use a medium weight. Body text stays 17px/1.6, the lead 20px/1.55.

### Space (added)

`--s-64` (`--s-96` and `--s-128` were planned and removed in block 2: nothing needed them). Section rhythm `clamp(64px, 9vw, 144px)`. Heading to content 48px from 768px, 32px below.

### Colour in the flow diagram

No new colour. Who acts at a station is shown by a label in words and by line style, never by hue alone:

- **Code** (`a program`): solid `--control-line` border.
- **AI** (`az MI`): dashed `--control-line` border, as in the reference's dashed nodes. Dashed reads as "a draft, not final", which is what the AI's output is.
- **You** (`te`): solid `--signal` border and a `--signal` label, since signal already means "needs a human".
- The paid station uses the paid green (`--central-*`). Accent stays reserved for what the visitor can press.

`--control-line` and `--signal` on `--bg` and `--panel` are measured at 3:1 or more in both themes before use.

### Components (added)

1. **Column row** (reference 1). Two to four columns, separated by vertical hairlines (a left border on every column but the first, 32px padding on each side of the line). Title in `--t-h3` and `--text`, body 17px in `--soft`, an optional meta line at the bottom in 14px `--muted`, aligned across columns. Below 768px the columns stack and the vertical lines become horizontal ones. No card, no background. Used where the content is parallel: the problem, the reasons to choose it. The problem's two survey figures sit in a row of their own from 768px, split by a vertical hairline with the same 32px on each side.
2. **Flow diagram** (reference 3), the page's one bold element. It merges what the solution and how-it-works sections now say twice: the five money-path stations, the same names as the demo, and at each one who does what. Nodes have a 1px border and a 6px radius (listed under "Borders, radius, shadow"); connectors are 1px `--control-line` lines with a small arrowhead. The content is a semantic ordered list; lines and arrows are decoration with `aria-hidden`. Two layouts go to the Owner on the style tile: (A) three actor lanes across the five stations, (B) one row of stations with the actors stacked under each. Below 768px both become one vertical list.
3. **Demo case** (replaces the reference's quote cards). `--panel` background, no border, no shadow, 6px radius, 32 to 48px padding. On top the customer's words in `--t-quote` between Hungarian quotation marks, at most 25 words, shortened with […] where needed without changing the meaning. Under it "Mit tett a rendszer:" and at most 2 sentences in 17px `--text`. At the bottom a meta line in 14px `--muted`: "Demóadat · 3. nap", and a link "Nézd meg a demóban". Two or three cases; from 1024px the first spans two thirds of the row.
4. **Contact block** (replaces "Hogyan indulunk"). A heading in `--t-h2`, one sentence, the primary button whose label says where it goes. Nothing else.

### Motion

None added on the landing. The demo keeps its one designed moment.

### Taken from the references and left out on purpose

- The near-black background and the acid-yellow card: they would break the portfolio palette.
- A small label above every heading: the sticky navigation already names each section.
- An arrow on every link: the link text says where it goes.

### Approved changes (2026-11-27, they override the text above)

1. **Flow diagram: option A.** Three lanes ("a program", "az MI", "te") across the five stations. Each lane's name sits on a hairline above the lane; inside a node the actor label is visually hidden but kept for screen readers. Horizontal from **1280px** (changed from 1024px at the quality gate, Owner 2026-11-27: at 1024 three station names wrapped and the nodes ran to four lines); below that both the lanes and the stations become one vertical list in which every node names its actor, at the full content width.
2. **No mono inside the diagram.** The reminder days and the 14-day threshold come from rules, not from the Ledger; mono stays reserved for numbers the code computes from the Ledger, and for the Demo day.
3. **The paid node's border uses `--central-ink`.** `--central-line` measured 1.83:1 on `--bg` in the light theme.
4. **Section rhythm is the total space between two sections:** `clamp(64px, 9vw, 144px)`, half above and half below the hairline.
5. **Demo cases layout:** from 1024px the first case spans the full row, the customer's words in the left two thirds and "Mit tett a rendszer" in the right third; the other two cases share the next row. One link under the cases, not one per case.
6. **Implementation notes:** heading levels on the real page are one higher than on the tile (section headings `h2`, station names `h3`). Use the class prefix `flow__`, never `.station` (the demo's money path owns it and draws its own track). The new `--t-h2` replaces the 26–36px one in `landing.css`.

Measured contrast (WCAG 2, in the browser, dark / light): `--control-line` on `--bg` 3.68 / 3.55, on `--panel` 3.28 / 3.28; `--signal` on `--bg` 6.88 / 5.90, on `--panel` 6.13 / 5.44; `--soft` on `--panel` 10.05 / 8.83; `--text` on `--panel` 13.16 / 12.68.
