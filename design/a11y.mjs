// Accessibility checks in a real browser, on the built pages served under a sub-path, both
// languages: headings, landmarks, names of every control, the keyboard path through the page
// and its visible focus, operating every kind of action by keyboard (the edit state included),
// the live region, status dots beside words, and text at 200 percent; for the page around the
// demo, in both themes: the computed contrast of every text, the readability rules (sizes, and
// --muted only for labels) on the whole landing, the flow diagram as a screen reader gets it,
// the demo cases as quotes, the comparison table's headers and its phone cards, and the keyboard
// through the navigation and back to top. Run after a build:
// node design/a11y.mjs. Prints one line per check; exits 1 if any fails. Writes what it prints
// to design/quality/a11y-run.txt as well.
// What it cannot judge (how a screen reader voices the page) is listed in
// design/quality/accessibility.md.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { cardWith, dayOf, nextDay, openPage, pageProblems, playTo, settle } from './browser.mjs';
import { startRun } from './run-file.mjs';
import { dist, serve } from './serve.mjs';

const runFile = startRun({ instrument: 'node design/a11y.mjs', file: 'design/quality/a11y-run.txt', failed: 'A11Y FAILED: the run ended early.' });
if (!existsSync(join(dist, 'index.html'))) throw new Error('no build in dist/: run npm run build first');
const { server, origin, base } = await serve();
const browser = await chromium.launch();
const problems = [];
const results = [];

function record(check, ok, detail = '') {
  results.push({ check, ok, detail });
}

/** The focused element, described. */
async function focused(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      name: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/[ ]+/g, ' ').slice(0, 50),
      outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
      visible: rect.width > 0 && rect.height > 0,
      key: el.id || `${el.tagName}:${(el.textContent || '').trim().slice(0, 30)}:${Math.round(rect.top + window.scrollY)}:${Math.round(rect.left)}`,
    };
  });
}

async function structure(page, label, lang) {
  const found = await page.evaluate(() => {
    const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
      .filter((h) => h.offsetParent !== null || getComputedStyle(h).position === 'absolute')
      .map((h) => Number(h.tagName[1]));
    const jumps = headings.filter((level, i) => i > 0 && level > headings[i - 1] + 1).length;
    const count = (selector) => document.querySelectorAll(selector).length;
    const dots = [...document.querySelectorAll('.dot')];
    // Words beside a dot: in its own element, or in the row or station it marks.
    const bareDots = dots.filter((dot) => {
      const holder = dot.parentElement?.textContent?.trim() ? dot.parentElement : dot.closest('li, tr, p, div');
      return dot.getAttribute('aria-hidden') !== 'true' || (holder?.textContent ?? '').trim() === '';
    }).length;
    const positiveTabindex = [...document.querySelectorAll('[tabindex]')].filter((el) => Number(el.getAttribute('tabindex')) > 0).length;
    return {
      h1: count('h1'),
      firstHeading: headings[0],
      jumps,
      main: count('main'),
      banner: count('body > div > header, body header.header'),
      footer: count('footer'),
      nav: count('nav'),
      lang: document.documentElement.lang,
      dots: dots.length,
      bareDots,
      positiveTabindex,
    };
  });
  record(`${label}: one h1, headings start at h1 and never skip a level`, found.h1 === 1 && found.firstHeading === 1 && found.jumps === 0, JSON.stringify({ h1: found.h1, jumps: found.jumps }));
  record(`${label}: landmarks (header, main, footer, nav)`, found.main === 1 && found.banner >= 1 && found.footer === 1 && found.nav >= 1, JSON.stringify({ main: found.main, footer: found.footer, nav: found.nav }));
  record(`${label}: page language is ${lang}`, found.lang === lang, found.lang);
  record(`${label}: every status dot is hidden from screen readers and sits beside words`, found.bareDots === 0, `${found.dots} dots, ${found.bareDots} bare`);
  record(`${label}: no positive tabindex (tab order is document order)`, found.positiveTabindex === 0, String(found.positiveTabindex));

  // Every control has an accessible name, from the browser's own accessibility tree.
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  // Not 'group': Chromium maps every <details> to an unnamed group, and its <summary> is what
  // names the disclosure. The page's own role=group elements are named (checked in e2e text).
  const roles = new Set(['button', 'link', 'textbox', 'combobox', 'switch', 'tab', 'checkbox', 'radio', 'spinbutton', 'searchbox', 'region', 'form', 'navigation', 'tabpanel', 'article']);
  const unnamed = nodes
    .filter((node) => !node.ignored && roles.has(node.role?.value) && !(node.name?.value ?? '').trim())
    .map((node) => node.role.value);
  record(`${label}: every control, form field and named region has an accessible name`, unnamed.length === 0, unnamed.join(', ') || `${nodes.length} nodes`);
  await cdp.detach();
}

/** Tabs through the whole page and checks that every visible control is reached, each with a visible focus ring. */
async function tabPath(page, label) {
  // On a fresh page the first Tab lands on the skip link.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  await settle(page);
  await page.keyboard.press('Tab');
  const first = await focused(page);
  record(`${label}: the first Tab stop is the skip link, shown with the focus ring`, first?.tag === 'a' && /Ugrás|Skip/.test(first?.name ?? '') && first.outline, first?.name);
  // Then day 1, walked from the top.
  await nextDay(page);
  await page.locator('.skip-link').focus();
  const seen = [await focused(page)];
  const keys = new Set([seen[0].key]);
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press('Tab');
    const now = await focused(page);
    if (!now) break;
    if (keys.has(now.key)) break;
    keys.add(now.key);
    seen.push(now);
  }
  // The walk's first stop was focused from code, which shows no ring by design (:focus-visible);
  // its ring under the keyboard is checked above.
  const noRing = seen.slice(1).filter((f) => !f.outline).map((f) => `${f.tag} "${f.name}"`);
  const reachable = await page.evaluate(() =>
    [...document.querySelectorAll('a[href], button, select, input, summary, [role=textbox], [tabindex="0"]')].filter((el) => {
      const rect = el.getBoundingClientRect();
      // A field inside a closed disclosure is not shown and not reachable until it opens.
      const closed = el.closest('details:not([open])') !== null && el.tagName !== 'SUMMARY';
      return !closed && rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden' && el.getAttribute('tabindex') !== '-1';
    }).length,
  );
  record(`${label}: Tab reaches every visible control (${seen.length} of ${reachable})`, seen.length >= reachable, seen.slice(0, 6).map((f) => f.name).join(' > '));
  record(`${label}: every focused control shows the focus ring`, noRing.length === 0, noRing.slice(0, 5).join('; '));
}

async function keyboardOperation(page, label) {
  const press = async (locator, key = 'Enter') => {
    await locator.focus();
    await page.keyboard.press(key);
    await settle(page);
  };
  // Day 0: the Promotion, by Enter.
  const promote = await cardWith(page, /^Mehet magától[?]/);
  await press(promote.getByRole('button', { name: 'Mehet magától', exact: true }));
  record(`${label}: a Promotion is decided with Enter`, (await cardWith(page, /^Mehet magától[?]/)) === undefined);
  // Next day, by Space.
  await press(page.locator('[data-primary="next-day"]'), ' ');
  record(`${label}: "Következő nap" works with Space`, (await dayOf(page)) === 1, `day ${await dayOf(page)}`);
  record(`${label}: focus stays on the day button after the day`, (await focused(page))?.name.includes('Következő nap') === true, (await focused(page))?.name);

  // The edit state by keyboard: open, type, leave with Escape, open again, send with Enter.
  const message = await cardWith(page, /Jóváhagyom és elküldöm/);
  const id = await message.getAttribute('data-proposal');
  const card = page.locator(`[data-proposal="${id}"]`);
  await press(card.getByRole('button', { name: 'Szerkesztem' }));
  const inBody = await page.evaluate(() => document.activeElement?.classList.contains('editor__body') === true);
  record(`${label}: opening the edit puts the caret into the message`, inBody);
  await page.keyboard.type(' Köszönjük.');
  await page.keyboard.press('Escape');
  await settle(page);
  const afterEscape = await focused(page);
  record(`${label}: Escape leaves the edit and returns focus to "Szerkesztem"`, (await card.locator('.editor').count()) === 0 && afterEscape?.name === 'Szerkesztem', afterEscape?.name);
  await press(card.getByRole('button', { name: 'Szerkesztem' }));
  await page.keyboard.type(' Köszönjük.');
  await page.keyboard.press('Shift+Tab');
  const inSubject = await page.evaluate(() => document.activeElement?.classList.contains('editor__subject') === true);
  record(`${label}: Shift+Tab moves from the message to the subject`, inSubject);
  await page.keyboard.press('Enter');
  await settle(page);
  record(`${label}: Enter in the subject sends the edited message`, (await page.locator(`.proposal-list > li:not(.is-leaving) > [data-proposal="${id}"]`).count()) === 0);
  record(`${label}: focus lands on the next Proposal or the list heading after a Decision`, (await focused(page)) !== null, (await focused(page))?.name);

  // A reply with an agreed Amount, by keyboard: the disclosure, the field, the verdict.
  await playTo(page, 9);
  const counter = await cardWith(page, /reggelizőterem/);
  await press(counter.locator('summary'));
  const field = counter.getByLabel('Megegyezett nettó összeg');
  await field.focus();
  await page.keyboard.type('527 760');
  await counter.locator('.agreed__sums').getByText(/670.255.Ft/).waitFor();
  record(`${label}: the agreed net Amount field is labelled and previews gross by typing`, true);
  await press(counter.getByRole('button', { name: 'Megnyertük' }));
  record(`${label}: "Megnyertük" works by keyboard`, (await cardWith(page, /reggelizőterem/)) === undefined);
}

async function liveRegion(page, label) {
  await page.evaluate(() => {
    window.__said = [];
    const region = document.querySelector('[role=status]');
    new MutationObserver(() => window.__said.push(region.textContent)).observe(region, { childList: true, characterData: true, subtree: true });
  });
  const start = await dayOf(page);
  for (let i = 0; i < 3; i++) await nextDay(page);
  // Decisions in between must not repeat the day's sentence.
  const send = await cardWith(page, /Jóváhagyom és elküldöm/);
  if (send) {
    await send.getByRole('button', { name: 'Jóváhagyom és elküldöm' }).click();
    await settle(page);
  }
  const said = await page.evaluate(() => window.__said.filter((text, i, all) => text !== all[i - 1]));
  const sentences = said.filter((text) => text.trim() !== '');
  const days = sentences.map((text) => /-?[0-9]+/.exec(text)?.[0]);
  const expected = [start + 1, start + 2, start + 3].map(String);
  record(
    `${label}: the live region says each new day and its new Proposals once`,
    JSON.stringify(days) === JSON.stringify(expected) && sentences.every((s) => /javaslat|proposal/.test(s)),
    sentences.join(' | '),
  );
}

async function resize(page, label) {
  // The visitor's own default text size at 200 percent (32px instead of 16px), as a browser's
  // text-size setting or text-only zoom sets it: every rem and em on the page doubles.
  const cdp = await page.context().newCDPSession(page);
  for (const width of [1280, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
    await page.waitForTimeout(300);
    const found = await pageProblems(page);
    const size = await page.evaluate(() => getComputedStyle(document.querySelector('main p') ?? document.body).fontSize);
    record(`${label}: text at 200% (default size 32px) at ${width}px, nothing cut off, no sideways scroll`, found.length === 0, `body text ${size}; ${found.join('; ')}`);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16, fixed: 13 } });
  }
  await cdp.detach();
  // Browser zoom to 200%: the same page at half the width.
  await page.setViewportSize({ width: 640, height: 450 });
  const zoomed = await pageProblems(page);
  record(`${label}: 1280px zoomed to 200% (640 CSS px)`, zoomed.length === 0, zoomed.join('; '));
}

async function phoneTabs(page, label) {
  await page.locator('#proposals-tab').focus();
  await page.keyboard.press('ArrowRight');
  const after = await page.evaluate(() => document.activeElement?.id);
  await page.keyboard.press('End');
  const end = await page.evaluate(() => document.activeElement?.id);
  await page.keyboard.press('Home');
  const home = await page.evaluate(() => document.activeElement?.id);
  record(`${label}: the phone tabs move with arrow keys, Home and End`, after === 'briefing-tab' && end === 'ledger-tab' && home === 'proposals-tab', `${after}, ${end}, ${home}`);
  const panelVisible = await page.locator('#proposals-region').isVisible();
  record(`${label}: the selected tab shows its panel`, panelVisible);
}

// ---- The page around the demo ------------------------------------------------------------------

/**
 * The contrast of every piece of text in the page around the demo (the bar, the sections, the
 * demo's own introduction, the back-to-top button), measured from the computed colours against
 * the background it sits on: 4.5:1, or 3:1 for large text (24px, or 18.66px bold).
 */
async function landingContrast(page, label, theme) {
  const found = await page.evaluate(() => {
    const parse = (colour) => {
      const parts = colour.slice(colour.indexOf('(') + 1, colour.indexOf(')')).split(',').map((p) => Number.parseFloat(p));
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const channel = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ({ r, g, b }) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const ratio = (x, y) => {
      const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
      return (hi + 0.05) / (lo + 0.05);
    };
    const background = (element) => {
      for (let el = element; el; el = el.parentElement) {
        const bg = parse(getComputedStyle(el).backgroundColor);
        if (bg.a > 0.5) return bg;
      }
      return parse(getComputedStyle(document.body).backgroundColor);
    };
    const roots = [
      ...document.querySelectorAll('.site-header, main > section:not(#demo), #demo > .landing__inner, .back-to-top:not([hidden])'),
    ];
    const failures = [];
    let checked = 0;
    let lowest = Infinity;
    for (const root of roots) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
        if (!own) continue;
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || style.visibility === 'hidden' || el.closest('.vh')) continue;
        const size = Number.parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        const value = ratio(parse(style.color), background(el));
        checked++;
        lowest = Math.min(lowest, value);
        if (value < (large ? 3 : 4.5)) failures.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}" ${value.toFixed(2)}`);
      }
    }
    return { checked, lowest: Number(lowest.toFixed(2)), failures };
  });
  record(
    `${label}: every text in the page around the demo meets its contrast floor in the ${theme} theme (${found.checked} texts, lowest ${found.lowest})`,
    found.checked > 50 && found.failures.length === 0,
    found.failures.slice(0, 5).join('; '),
  );
}

/** The comparison is a real table with a caption and headers where it shows; cards with labels where it does not. */
async function landingSemantics(page, label) {
  const found = await page.evaluate(() => {
    const table = document.querySelector('.compare__table');
    const cards = document.querySelector('.compare__cards');
    const shown = (el) => el !== null && getComputedStyle(el).display !== 'none';
    return {
      table: shown(table),
      cards: shown(cards),
      caption: table?.querySelector('caption')?.textContent?.trim() ?? '',
      columns: table?.querySelectorAll('thead th[scope="col"]').length ?? 0,
      rows: table?.querySelectorAll('tbody th[scope="row"]').length ?? 0,
      cells: table?.querySelectorAll('tbody td').length ?? 0,
      ours: document.querySelector('.compare__row--ours th')?.textContent ?? '',
      labels: cards?.querySelectorAll('dt').length ?? 0,
      navLabel: document.querySelector('nav.site-nav')?.getAttribute('aria-label') ?? '',
      sections: [...document.querySelectorAll('main > section')].filter((s) => !s.getAttribute('aria-labelledby') || !document.getElementById(s.getAttribute('aria-labelledby'))).length,
    };
  });
  record(`${label}: the comparison is a table with a caption, 6 column and 6 row headers, 30 cells`, found.caption !== '' && found.columns === 6 && found.rows === 6 && found.cells === 30, JSON.stringify(found));
  record(`${label}: this system's row is named as ours in its heading cell`, /Ez a rendszer|This system/.test(found.ours), found.ours);
  record(`${label}: the navigation is named, every section is named by its heading`, found.navLabel !== '' && found.sections === 0, `${found.navLabel}; ${found.sections} unnamed`);
  return found;
}

/**
 * The readability rules of the landing (design/DESIGN_SYSTEM.md) on the whole page around the
 * demo: the bar, every section, the demo's own introduction and the back-to-top button (the
 * demo itself and the footer are not the landing): nothing under 14px; reading text at least
 * 17px, the comparison table's 16px the one exception; --muted only for labels, meta lines and
 * sources, never for a sentence the visitor has to understand.
 */
async function landingReadability(page, label) {
  const found = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--muted)';
    document.body.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    // Labels, meta lines and sources, a button's label, and the bar's links and switches.
    const labels = [
      '.site-header, .back-to-top, .btn',
      '.hero__note, .col__meta, .stat__source, .flow__who, .flow__lane',
      '.case__label, .case__meta, .hints__day',
      '.compare__table thead, .compare__kind, .compare__cells dt, .landing__small',
    ].join(', ');
    // Five columns of short phrases: 16px, the one exception to the 17px reading rule.
    const table = '.compare__table';
    const small = [];
    const under17 = [];
    const inMuted = [];
    let checked = 0;
    for (const root of document.querySelectorAll('.site-header, main > section:not(#demo), #demo > .landing__inner, .back-to-top:not([hidden])')) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
        if (!own) continue;
        const box = el.getBoundingClientRect();
        // Visually hidden: the actor inside a node while its lane names it.
        if (box.width <= 1 || box.height <= 1) continue;
        const style = getComputedStyle(el);
        const size = Number.parseFloat(style.fontSize);
        const isLabel = el.closest(labels) !== null;
        const floor = isLabel ? 14 : el.closest(table) ? 16 : 17;
        const name = `${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}"`;
        checked++;
        if (size < 14) small.push(`${name} ${size}px`);
        else if (size < floor) under17.push(`${name} ${size}px`);
        if (style.color === muted && !isLabel) inMuted.push(name);
      }
    }
    const sections = [...document.querySelectorAll('main > section:not(#demo)')].length;
    // The demo's day hints are prose: at most 60ch, measured as 60 zeros in the hints' own font.
    const hints = document.querySelector('#demo .hints');
    let hintsWidth = -1;
    let sixtyCh = 0;
    if (hints) {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
      probe.textContent = '0'.repeat(60);
      hints.append(probe);
      sixtyCh = probe.getBoundingClientRect().width;
      probe.remove();
      hintsWidth = hints.getBoundingClientRect().width;
    }
    const hintsSize = hints ? Number.parseFloat(getComputedStyle(hints).fontSize) : 0;
    return { checked, small, under17, inMuted, sections, hintsWidth: Math.round(hintsWidth), sixtyCh: Math.round(sixtyCh), hintsSize };
  });
  record(
    `${label}: the whole landing (bar, ${found.sections} sections, the demo's introduction) has no text under 14px (${found.checked} texts)`,
    found.sections === 7 && found.checked > 150 && found.small.length === 0,
    found.small.slice(0, 5).join('; '),
  );
  record(`${label}: its reading text is at least 17px (the comparison table 16px); only labels, meta lines and sources are smaller`, found.under17.length === 0, found.under17.slice(0, 5).join('; '));
  record(`${label}: no explanation in --muted on the landing; only labels, meta lines and sources`, found.inMuted.length === 0, found.inMuted.slice(0, 5).join('; '));
  record(
    `${label}: the demo's day hints are 17px prose at most 60ch wide`,
    found.hintsWidth > 0 && found.hintsWidth <= found.sixtyCh + 1 && found.hintsSize === 17,
    `${found.hintsWidth}px wide, 60ch ${found.sixtyCh}px, ${found.hintsSize}px`,
  );
}

/**
 * The demo cases as a screen reader gets them: a list of three, each a figure whose customer's
 * words are a blockquote, and whose caption (the meta line) marks it as demo data with its day.
 */
async function casesSemantics(page, label) {
  const found = await page.evaluate(() => {
    const list = document.querySelector('#examples ul.cases');
    const items = list ? [...list.children] : [];
    return {
      items: items.filter((item) => item.tagName === 'LI').length,
      figures: items.filter((item) => item.querySelector(':scope > figure > blockquote') && item.querySelector(':scope > figure > figcaption')).length,
      captions: items.map((item) => item.querySelector('figcaption')?.textContent?.trim() ?? ''),
    };
  });
  const tree = await page.locator('#examples ul.cases').ariaSnapshot();
  const quotes = (tree.match(/- blockquote/g) ?? []).length;
  const named = found.captions.filter((caption) => caption !== '' && tree.includes(`- figure "${caption}"`)).length;
  record(
    `${label}: the demo cases are a list of three figures, each the customer's words as a blockquote, named by its meta line`,
    tree.trimStart().startsWith('- list') && found.items === 3 && found.figures === 3 && quotes === 3 && named === 3,
    JSON.stringify({ items: found.items, figures: found.figures, quotes, named, captions: found.captions }),
  );
}

/**
 * The flow diagram as a screen reader gets it: an ordered list of the five stations, each named
 * by an h3, every node read with its actor's name, the lines, arrows and lane names left out.
 */
async function flowSemantics(page, label) {
  const found = await page.evaluate(() => {
    const list = document.querySelector('#how-it-works .flow > ol.flow__stations');
    const stops = list ? [...list.children] : [];
    return {
      ordered: list?.tagName === 'OL',
      stations: stops.filter((stop) => stop.tagName === 'LI' && stop.querySelector('h3')).length,
      decorative: [...document.querySelectorAll('#how-it-works .flow__link, #how-it-works .flow__lane, #how-it-works .flow__swatch')].every(
        (el) => el.getAttribute('aria-hidden') === 'true',
      ),
      lanes: [...document.querySelectorAll('#how-it-works .flow__lane')].map((lane) => lane.textContent.trim()),
      nodes: [...document.querySelectorAll('#how-it-works .flow__act')].map((node) => node.textContent.trim().replace(/[ ]+/g, ' ')),
    };
  });
  const tree = await page.locator('#how-it-works ol.flow__stations').ariaSnapshot();
  const headings = (tree.match(/- heading "[^"]+" \[level=3\]/g) ?? []).length;
  const unread = found.nodes.filter((node) => !tree.includes(node));
  // A lane name alone on a line of the tree would mean it is read; it should only be read inside a node.
  const laneAlone = found.lanes.filter((lane) => new RegExp(`^ *- (paragraph|text): ${lane}$`, 'm').test(tree));
  record(
    `${label}: the flow diagram is an ordered list of five stations, each named by an h3`,
    found.ordered && found.stations === 5 && headings === 5 && tree.trimStart().startsWith('- list'),
    JSON.stringify({ ordered: found.ordered, stations: found.stations, headings }),
  );
  record(`${label}: every node of the diagram is read with its actor's name`, found.nodes.length === 11 && unread.length === 0, unread.join('; ') || `${found.nodes.length} nodes`);
  record(`${label}: the diagram's lines, arrows, swatches and lane names are hidden from screen readers`, found.decorative && laneAlone.length === 0, laneAlone.join(', '));
}

async function landingKeyboard(page, label) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.site-nav__link[href="#alternatives"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const onHeading = await page.evaluate(() => document.activeElement?.id);
  record(`${label}: Enter on a section link puts focus on that section's heading`, onHeading === 'alternatives-heading', onHeading);
  const ring = await focused(page);
  record(`${label}: the heading reached by keyboard shows the focus ring`, ring?.outline === true, ring?.name);
  await page.keyboard.press('Tab');
  const next = await page.evaluate(() => {
    const heading = document.getElementById('alternatives-heading');
    const now = document.activeElement;
    return { after: heading !== null && now !== null && (heading.compareDocumentPosition(now) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, name: now?.textContent?.trim().slice(0, 40) };
  });
  record(`${label}: the next Tab continues from the section, not from the top of the page`, next.after, next.name);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.locator('.back-to-top').waitFor({ state: 'visible' });
  await page.locator('.back-to-top').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const top = await page.evaluate(() => ({ id: document.activeElement?.id, y: window.scrollY }));
  record(`${label}: "back to top" by keyboard returns to the top with focus on the page's title`, top.id === 'top-heading' && top.y === 0, JSON.stringify(top));
  // The first stops after the skip link are the brand and the section links, in page order.
  await page.locator('.skip-link').focus();
  const expected = ['#top', '#problem', '#how-it-works', '#examples', '#demo', '#alternatives', '#why-us', '#contact'];
  const order = [];
  for (let i = 0; i < expected.length; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement?.getAttribute('href')));
  }
  record(`${label}: Tab goes brand, then the seven section links in page order`, JSON.stringify(order) === JSON.stringify(expected), order.join(' '));
}

/** What stopped the main body before its end, if anything: the run then ended early. */
let early;
try {
  for (const [file, lang] of [
    ['index.html', 'hu'],
    ['en.html', 'en'],
  ]) {
    for (const theme of ['dark', 'light']) {
      const { page, context } = await openPage(browser, { base, origin, file, width: 1440, theme, problems });
      if (theme === 'light') await structure(page, `${lang} 1440 light day 0`, lang);
      await landingContrast(page, `${lang} 1440`, theme);
      await landingReadability(page, `${lang} 1440 ${theme}`);
      if (theme === 'dark') await flowSemantics(page, `${lang} 1440`);
      if (theme === 'dark') await casesSemantics(page, `${lang} 1440`);
      const semantics = await landingSemantics(page, `${lang} 1440 ${theme}`);
      record(`${lang} 1440 ${theme}: at desktop width the table shows and the cards do not`, semantics.table && !semantics.cards);
      if (theme === 'dark') await landingKeyboard(page, `${lang} 1440`);
      await context.close();
    }
    {
      const { page, context } = await openPage(browser, { base, origin, file, width: 390, height: 844, theme: 'light', problems });
      await landingContrast(page, `${lang} 390`, 'light');
      await landingReadability(page, `${lang} 390 light`);
      await flowSemantics(page, `${lang} 390`);
      await casesSemantics(page, `${lang} 390`);
      const semantics = await landingSemantics(page, `${lang} 390 light`);
      record(`${lang} 390: on a phone the rows are cards, each cell labelled with its column`, semantics.cards && !semantics.table && semantics.labels === 30, JSON.stringify({ cards: semantics.cards, labels: semantics.labels }));
      await context.close();
    }
  }
  for (const [file, lang] of [
    ['index.html', 'hu'],
    ['en.html', 'en'],
  ]) {
    const { page, context } = await openPage(browser, { base, origin, file, width: 1440, problems });
    await structure(page, `${lang} 1440 day 0`, lang);
    await nextDay(page);
    await structure(page, `${lang} 1440 day 1`, lang);
    await tabPath(page, `${lang} 1440 day 1`);
    await context.close();
  }
  {
    const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 1440, problems });
    await keyboardOperation(page, 'hu 1440');
    await liveRegion(page, 'hu 1440');
    await resize(page, 'hu');
    await context.close();
  }
  {
    const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 390, height: 844, problems });
    await nextDay(page);
    await structure(page, 'hu 390 day 1', 'hu');
    await tabPath(page, 'hu 390 day 1');
    await phoneTabs(page, 'hu 390');
    await context.close();
  }
  {
    const { page, context } = await openPage(browser, { base, origin, file: 'en.html', width: 1440, problems });
    await resize(page, 'en');
    await context.close();
  }
} catch (error) {
  early = { error };
} finally {
  await browser.close();
  server.close();
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.check}${r.detail ? `  [${r.detail}]` : ''}`);
for (const p of problems) console.log(`PROBLEM  ${p}`);
const failed = results.filter((r) => !r.ok).length + problems.length + (early ? 1 : 0);
if (early) runFile.endedEarly(early.error);
runFile.verdict(failed === 0 ? `A11Y PASSED: ${results.length} checks.` : `A11Y FAILED: ${failed} of ${results.length} checks or problems.`);
process.exitCode = failed === 0 ? 0 : 1;
