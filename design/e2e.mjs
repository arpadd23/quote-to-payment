// The demo page in a real browser, end to end, against the built folder served under a
// sub-path. Run with `npm run e2e` (builds first). It plays the three weeks as a visitor
// would, then fails on any console error or warning, any request leaving the server, any
// sideways page scroll or lost value or raw slot in the page text at a page check, and any
// page action whose focus it checks (every one the page check follows but the reload, the back
// and the double clicks whose first click moves or removes their button) after which keyboard
// focus fell back to the page body. It checks that React
// hydrates the static HTML instead of painting it again (the hero's h1 is the node the static HTML had before the
// bundle ran), in both languages and both themes, with no layout shift and no flash of the
// wrong theme, once more on a development build, whose React reports any attribute that differs
// between the static HTML and the first render. Then it double-clicks every kind of action
// (each must happen once), reloads in the middle of a run, follows the language switch and
// the back button, follows every link of the page's navigation bar and the back-to-top button
// in both languages at desktop and phone width, checks at the very end of the page that the
// back-to-top button covers no link and no text of the footer at five widths, checks the flow
// diagram of How it works at eight widths (an ordered list of the stations, every node naming its
// actor for a screen reader, three lanes from 1280px and one vertical list below at the full
// content width, a legend that never leaves one item alone on a line, no mono, no sideways
// scroll), checks the problem's figures, Examples, Why this and Contact at seven widths from 360
// to 1920 (the two figures in a row of their own from 768px with their captions in --soft, three
// demo cases as blockquotes with their meta lines and the layout of each, the four reasons'
// layout, the contact button to the portfolio site, no sideways scroll), opens the pages with
// JavaScript off (the page still reads and its links still jump, and nothing that needs
// JavaScript shows), and serves the same folder at the server root and under a second sub-path.
// It prints the page actions it performed, by kind, how many of them the page check followed
// and after how many of those it checked focus, and apart from them its passes and section
// labels, and writes what it prints to
// design/quality/e2e-run.txt as well.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { arrival, boundedWait, cardWith, cards, DAY_TURNS, dayOf, hydration, nextDay, openPage, pageProblems, scrollSettled, SECTIONS, settle } from './browser.mjs';
import { startRun } from './run-file.mjs';
import { dist, root, serve } from './serve.mjs';

const runFile = startRun({ instrument: 'node design/e2e.mjs', file: 'design/quality/e2e-run.txt', failed: 'E2E FAILED: the run ended early.' });
if (!existsSync(join(dist, 'index.html'))) throw new Error('no build in dist/: run npm run build first');
const { server, origin, base } = await serve();
const browser = await chromium.launch();
const problems = [];
/**
 * Every page action the script performed, by kind: each click, double click, next day, reload,
 * back and forward, whatever follows it. Those run through `act` are also settled and followed
 * by the page check, and so are the reload and back; the others (the steps that only reach a
 * state, such as the days before the reload, and those checked another way, such as forward) are
 * counted where they are performed. Key presses, typing, filling a field, choosing an option,
 * opening a page and scrolling are not page actions.
 */
const actions = { click: 0, 'double click': 0, 'next day': 0, reload: 0, back: 0, forward: 0 };
/**
 * How many of the counted page actions the page check (`pageProblems`) followed (every one run
 * through `act`, plus the reload and back), and after how many of those it also checked that
 * focus did not fall back to the page body. Counted in `checkAfter`, where the check runs.
 */
const checkedActions = { page: 0, focus: 0 };
/** The passes and section labels: a width, a theme, a served path, a summary. Not page actions. */
const passes = [];

/** Counts one performed page action of `kind`, one of the keys of `actions`. */
function performed(kind) {
  if (!Object.hasOwn(actions, kind)) throw new Error(`not a kind of page action: ${kind}`);
  actions[kind]++;
}

function fail(where, message) {
  problems.push(`${where}: ${message}`);
}

function check(where, condition, message) {
  if (!condition) fail(where, message);
}

/**
 * Runs the page check after a performed page action of `kind` (a key of `actions`), with the
 * focus check or without it, and counts the action and the checks.
 */
async function checkAfter(page, where, kind, { focus }) {
  for (const problem of await pageProblems(page, { afterAction: focus })) fail(where, problem);
  checkedActions.page++;
  if (focus) checkedActions.focus++;
  performed(kind);
}

/**
 * Runs an action of `kind` (a key of `actions`), waits for it to settle, checks the page after
 * it, and counts it. `focusKept: false` for a double click whose first click moves or removes
 * its button: the second lands on whatever moved under the pointer, and a click on plain text
 * puts focus on the page body in any browser.
 */
async function act(page, where, kind, action, { focusKept = true } = {}) {
  await action();
  await settle(page);
  await checkAfter(page, where, kind, { focus: focusKept });
}

async function headingOf(card) {
  return card.locator('h3').innerText();
}

/**
 * The first card whose text matches and that shows the button `name`, or undefined. A Reply
 * about a Quote that is no longer open offers fewer verdicts than one about an open Quote.
 */
async function cardOffering(page, pattern, name) {
  const all = cards(page);
  const count = await all.count();
  for (let i = 0; i < count; i++) {
    const card = all.nth(i);
    if (!pattern.test(await card.innerText())) continue;
    if ((await card.getByRole('button', { name, exact: true }).count()) > 0) return card;
  }
  return undefined;
}

// ---- The Hungarian page at desktop width: the whole story by hand ---------------------------

async function hungarianByHand() {
  const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 1440, problems });
  const where = (text) => `hu 1440 day ${text}`;
  for (const problem of await pageProblems(page)) fail(where(0), problem);

  check(where(0), (await dayOf(page)) === 0, 'the demo does not open on day 0');
  check(where(0), await page.getByText('Te vagy a cég vezetője.').isVisible(), 'no orientation sentence on day 0');
  const first = cards(page).first();
  check(where(0), (await headingOf(first)) === 'Mehet magától?', 'the first Proposal is not the waiting Promotion');
  check(where(0), /második ajánlat-emlékeztető/i.test(await first.innerText()), 'the Promotion does not name its Category');

  await act(page, where('0, promote'), 'click', () => first.getByRole('button', { name: 'Mehet magától' }).click());
  check(where(0), (await cards(page).count()) === 0, 'the Promotion did not leave the list');

  const done = { edit: false, agreed: false, overpayment: false, escalation: false, accept: false };
  /** The next day, then what the walk-through does with that day's Proposals. */
  async function dayByHand() {
    await act(page, `hu next day from ${await dayOf(page)}`, 'next day', () => nextDay(page));
    const day = await dayOf(page);

    // A refused edit, then a corrected one, on the first message of the first day that has one.
    const message = !done.edit ? await cardWith(page, /Jóváhagyom és elküldöm/) : undefined;
    if (message) {
      const id = await message.getAttribute('data-proposal');
      await message.getByRole('button', { name: 'Szerkesztem' }).click();
      performed('click');
      const body = message.locator('.editor__body');
      await body.click();
      performed('click');
      await page.keyboard.press('Control+End');
      await page.keyboard.type(' Kérjük, három napon belül.');
      // Checked while typing, before anything is sent.
      await message.locator('.editor__refusal').waitFor();
      check(where(day), /betűvel írt szám/.test(await message.locator('.editor__refusal').innerText()), 'the live check does not name a number word');
      for (let i = 0; i < ' Kérjük, három napon belül.'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type(' Kérjük, 3 napon belül.');
      await act(page, where(`${day}, refused edit`), 'click', () => message.locator('form button[type="submit"]').click());
      const refusal = page.locator(`[data-proposal="${id}"] .editor__refusal`);
      check(where(day), await refusal.isVisible(), 'the refused edit shows no refusal');
      check(where(day), /saját szám áll [(].3.[)]/.test(await refusal.innerText()), 'the refusal does not quote the digit it found');
      check(where(day), (await page.locator(`[data-proposal="${id}"]`).count()) === 1, 'the refused edit left the list');
      // Focus stayed on the send button; back into the text to correct it.
      await page.locator(`[data-proposal="${id}"] .editor__body`).click();
      performed('click');
      await page.keyboard.press('Control+End');
      for (let i = 0; i < ' Kérjük, 3 napon belül.'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type(' Kérjük, mihamarabb rendezze.');
      await act(page, where(`${day}, corrected edit`), 'click', () => page.locator(`[data-proposal="${id}"] form button[type="submit"]`).click());
      check(where(day), (await page.locator(`.proposal-list > li:not(.is-leaving) > [data-proposal="${id}"]`).count()) === 0, 'the corrected edit did not go out');
      check(where(day), /Szerkesztve hagytad jóvá/.test(await page.locator('.ledger').innerText()), 'the Ledger does not say the edit was approved');
      done.edit = true;
    }

    const overpayment = await cardWith(page, /^Túlfizetés/);
    if (overpayment) {
      await act(page, where(`${day}, overpayment`), 'click', () => overpayment.getByRole('button', { name: 'Visszautalom' }).click());
      done.overpayment = true;
    }

    const counter = await cardWith(page, /reggelizőterem/);
    if (counter && !done.agreed) {
      await counter.locator('summary').click();
      performed('click');
      await counter.getByLabel('Megegyezett nettó összeg').fill('527 760');
      await counter.locator('.agreed__sums').getByText(/670.255.Ft/).waitFor();
      await act(page, where(`${day}, agreed Amount`), 'click', () => counter.getByRole('button', { name: 'Megnyertük' }).click());
      check(where(day), /megegyezett nettó 527.760.Ft/.test(await page.locator('.ledger').innerText()), 'the Ledger does not record the agreed net Amount');
      done.agreed = true;
    }

    // An accept the model read waits for the visitor (ADR 0004): the first one is confirmed by hand.
    const accept = !done.accept ? await cardWith(page, /^Elfogadás, amely megerősítésre vár/) : undefined;
    if (accept) {
      const text = await accept.innerText();
      check(where(day), /A modell szerint: elfogadás[.]/.test(text), 'the accept card does not show the recorded Reading');
      check(where(day), /elfogadásnak olvasta.*egy ember megerősíti/s.test(text), 'the accept card does not say a person must confirm');
      const won = /Megnyertnek jelölted/g;
      const before = ((await page.locator('.ledger').innerText()).match(won) ?? []).length;
      await act(page, where(`${day}, confirm accept`), 'click', () => accept.getByRole('button', { name: 'Megnyertük' }).click());
      const after = ((await page.locator('.ledger').innerText()).match(won) ?? []).length;
      check(where(day), after === before + 1, 'the Ledger does not record the confirmed accept as won');
      done.accept = true;
    }

    const escalation = await cardWith(page, /^Lejárt számla: mi legyen vele/);
    if (escalation) {
      await act(page, where(`${day}, escalation`), 'click', () => escalation.getByRole('button', { name: 'Átadom behajtásra' }).click());
      done.escalation = true;
    }

    // A mix: approve the first message waiting, keep open on even days the first reply that can be kept open.
    const send = await cardWith(page, /Jóváhagyom és elküldöm/);
    if (send) await act(page, where(`${day}, approve`), 'click', () => send.getByRole('button', { name: 'Jóváhagyom és elküldöm' }).click());
    const reply = day % 2 === 0 ? await cardOffering(page, /^Válasz, amely döntést kér/, 'Nyitva marad') : undefined;
    if (reply) await act(page, where(`${day}, keep open`), 'click', () => reply.getByRole('button', { name: 'Nyitva marad' }).click());
    const promote = await cardWith(page, /^Mehet magától[?]/);
    if (promote) await act(page, where(`${day}, promote`), 'click', () => promote.getByRole('button', { name: 'Mehet magától' }).click());
  }
  await boundedWait({ waitingFor: 'the page to reach day 21 by hand', turns: DAY_TURNS, until: async () => (await dayOf(page)) >= 21, step: dayByHand });

  for (const [what, did] of Object.entries(done)) check('hu by hand', did, `never got to: ${what}`);
  check('hu day 21', await page.locator('#closing').isVisible(), 'no closing summary after day 21');
  check('hu day 21', /A három hét számokban/.test(await page.locator('#closing').innerText()), 'the closing summary has no heading');

  // The one-Quote filter, and a sent message opened in place.
  await page.locator('.ledger select').selectOption('Q-06');
  const opened = page.locator('.entry__message summary').first();
  await act(page, 'hu filter Q-06', 'click', () => opened.click());
  check('hu filter', await page.locator('.entry__message[open] .slot').first().isVisible(), 'the opened message marks no slot');

  // Start again, then let it play by itself to the end.
  await act(page, 'hu restart', 'click', () => page.locator('.header__primary .btn').click());
  check('hu restart', (await dayOf(page)) === 0, 'restart did not go back to day 0');
  await act(page, 'hu autoplay', 'click', () => page.getByRole('button', { name: 'Lejátszás magától' }).click());
  check('hu autoplay', (await dayOf(page)) === 21, `autoplay stopped on day ${await dayOf(page)}`);
  check('hu autoplay', await page.locator('#closing').isVisible(), 'no closing summary after autoplay');
  passes.push('hu by hand');
  await context.close();
}

// ---- The English page: a shorter pass ------------------------------------------------------

async function englishPass() {
  const { page, context } = await openPage(browser, { base, origin, file: 'en.html', width: 1440, problems });
  for (const problem of await pageProblems(page)) fail('en 1440', problem);
  check('en', await page.getByText('are Hungarian demo data').isVisible(), 'the English page does not say the data is Hungarian');
  check('en', (await headingOf(cards(page).first())) === 'Let it go alone?', 'the first English Proposal is not the Promotion');
  await act(page, 'en promote', 'click', () => cards(page).first().getByRole('button', { name: 'Let it go alone' }).click());
  for (let i = 0; i < 3; i++) await act(page, `en next day ${i + 1}`, 'next day', () => nextDay(page));
  const send = await cardWith(page, /Approve and send/);
  if (send) await act(page, 'en approve', 'click', () => send.getByRole('button', { name: 'Approve and send' }).click());
  check('en', (await dayOf(page)) === 3, 'the English page is not on day 3');
  passes.push('en');
  await context.close();
}

// ---- A phone: tabs, the bottom bar --------------------------------------------------------

async function phonePass() {
  // With motion allowed, so the arrival and the closing-up of the list run too.
  const { page, context } = await openPage(browser, {
    base,
    origin,
    file: 'index.html',
    width: 390,
    height: 844,
    reducedMotion: 'no-preference',
    problems,
  });
  for (const problem of await pageProblems(page)) fail('hu 390', problem);
  await act(page, 'hu 390 promote', 'click', () => cards(page).first().getByRole('button', { name: 'Mehet magától' }).click());
  for (let i = 0; i < 3; i++) await act(page, `hu 390 next day ${i + 1}`, 'next day', () => nextDay(page));
  const send = await cardWith(page, /Jóváhagyom és elküldöm/);
  if (send) await act(page, 'hu 390 approve', 'click', () => send.getByRole('button', { name: 'Jóváhagyom és elküldöm' }).click());
  for (const tab of ['briefing', 'ledger', 'proposals']) {
    await act(page, `hu 390 tab ${tab}`, 'click', () => page.locator(`#${tab}-tab`).click());
  }
  // The whole Ledger, every customer name and job title of the Cast, at the narrowest width.
  await act(page, 'hu 390 ledger tab', 'click', () => page.locator('#ledger-tab').click());
  await act(page, 'hu 390 earlier days', 'click', () => page.locator('.ledger__more').click());
  for (const width of [360, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const problem of await pageProblems(page)) fail(`hu ${width} whole ledger`, problem);
  }
  passes.push('hu 390');
  await context.close();
}

// ---- Two rapid clicks on every action do nothing twice ---------------------------------------

/** The ids of the visible Proposal cards. */
async function cardIds(page) {
  return cards(page).evaluateAll((all) => all.map((card) => card.getAttribute('data-proposal')));
}

/**
 * Double-clicks `button` inside the card `id` and checks that exactly that one Proposal was
 * decided: every other card that was there before is still there.
 */
async function doubleClickDecision(page, where, id, buttonName) {
  const before = await cardIds(page);
  const card = page.locator(`.proposal-list > li:not(.is-leaving) > [data-proposal="${id}"]`);
  await act(page, where, 'double click', () => card.getByRole('button', { name: buttonName, exact: true }).dblclick(), { focusKept: false });
  const after = await cardIds(page);
  check(where, !after.includes(id), `${buttonName}: the Proposal did not leave the list`);
  const lost = before.filter((other) => other !== id && !after.includes(other));
  check(where, lost.length === 0, `${buttonName}: the second click also decided ${lost.join(', ')}`);
}

async function rapidClicks() {
  const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 1440, problems });
  const where = (text) => `hu rapid ${text}`;
  const covered = new Set();

  // Day 0: the Promotion, approved by a double click.
  const promote = await cardWith(page, /^Mehet magától[?]/);
  await doubleClickDecision(page, where('promote'), await promote.getAttribute('data-proposal'), 'Mehet magától');
  covered.add('promote');

  // "Next day" twice in a row moves one day, every time.
  const verdicts = [
    ['send', /Jóváhagyom és elküldöm/, ['Jóváhagyom és elküldöm', 'Nem küldöm']],
    ['reply', /^Válasz, amely döntést kér/, ['Nyitva marad', 'Elveszett', 'Megnyertük']],
    ['escalate', /^Lejárt számla: mi legyen vele/, ['Még várok', 'Átadom behajtásra', 'Leírom']],
    ['overpayment', /^Túlfizetés/, ['Jóváírásként marad', 'Visszautalom']],
    ['promote', /^Mehet magától[?]/, ['Maradjon jóváhagyásos', 'Mehet magától']],
  ];
  const used = { send: 0, reply: 0, escalate: 0, overpayment: 0, promote: 0 };
  /** The next day by a double click, then that day's Decisions, edit and take-back by double clicks. */
  async function dayByDoubleClicks() {
    const day = await dayOf(page);
    // Into the last day the button itself is replaced (by "Újrakezdés", beside a new sentence),
    // so the second click may land on text; before that the same button stays under the pointer.
    await act(page, where(`next day from ${day}`), 'double click', () => page.locator('[data-primary="next-day"]').dblclick(), { focusKept: day + 1 < 21 });
    check(where(`next day from ${day}`), (await dayOf(page)) === day + 1, `a double click moved from day ${day} to day ${await dayOf(page)}`);
    covered.add('next-day');

    // Each kind of Decision, each verdict, by a double click, in turn over the days, on the
    // first card of that kind that offers the verdict.
    for (const [kind, pattern, names] of verdicts) {
      const name = names[used[kind] % names.length];
      const card = await cardOffering(page, pattern, name);
      if (!card) continue;
      used[kind]++;
      await doubleClickDecision(page, where(`day ${day + 1} ${kind} ${name}`), await card.getAttribute('data-proposal'), name);
      covered.add(`${kind}:${name}`);
    }

    // An edit sent by a double click on its send button goes out once.
    if (!covered.has('edit')) {
      const message = await cardWith(page, /Jóváhagyom és elküldöm/);
      if (message) {
        const id = await message.getAttribute('data-proposal');
        await message.getByRole('button', { name: 'Szerkesztem' }).dblclick();
        performed('double click');
        check(where('edit'), await message.locator('.editor__body').isVisible(), 'a double click on Szerkesztem did not leave the editor open');
        await message.locator('.editor__body').click();
        performed('click');
        await page.keyboard.press('Control+End');
        await page.keyboard.type(' Köszönjük.');
        const before = await cardIds(page);
        await act(page, where('edit send'), 'double click', () => message.locator('form button[type="submit"]').dblclick(), { focusKept: false });
        const after = await cardIds(page);
        check(where('edit send'), !after.includes(id), 'the edited message did not go out');
        check(where('edit send'), before.filter((o) => o !== id && !after.includes(o)).length === 0, 'the second click decided another Proposal');
        covered.add('edit');
      }
    }

    // Taking a Category back, by a double click, takes it back once and leaves the others.
    if (!covered.has('take-back')) {
      const takeBack = page.locator('.approval__action').first();
      if ((await takeBack.count()) > 0) {
        const alone = await page.locator('.approval__action').count();
        await act(page, where('take back'), 'double click', () => takeBack.dblclick(), { focusKept: false });
        check(where('take back'), (await page.locator('.approval__action').count()) === alone - 1, 'a double click took back more than one Category');
        covered.add('take-back');
      }
    }
  }
  await boundedWait({ waitingFor: 'the page to reach day 21 by double clicks', turns: DAY_TURNS, until: async () => (await dayOf(page)) >= 21, step: dayByDoubleClicks });

  // Start again twice in a row: one fresh run on day 0, working.
  await act(page, where('restart'), 'double click', () => page.locator('.header__primary .btn').dblclick());
  check(where('restart'), (await dayOf(page)) === 0, 'a double click on Újrakezdés did not land on day 0');
  await act(page, where('after restart'), 'next day', () => nextDay(page));
  check(where('after restart'), (await dayOf(page)) === 1, 'the restarted demo does not move on');
  covered.add('restart');

  // The switches and toggles: a double click is one press, not two that cancel out.
  const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await act(page, where('theme switch'), 'double click', () => page.locator('.theme-switch').dblclick());
  const themeAfter = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check(where('theme switch'), themeAfter !== themeBefore, `a double click left the theme at ${themeAfter}`);
  await act(page, where('theme switch back'), 'click', () => page.locator('.theme-switch').click());
  covered.add('theme');
  // The opened days push the toggle down the page, so the second click lands on Ledger text.
  await act(page, where('earlier days'), 'double click', () => page.locator('.ledger__more').dblclick(), { focusKept: false });
  check(where('earlier days'), (await page.locator('.ledger__more').getAttribute('aria-expanded')) === 'true', 'a double click did not leave the earlier days open');
  covered.add('ledger-toggle');
  await act(page, where('autoplay'), 'double click', () => page.getByRole('button', { name: 'Lejátszás magától' }).dblclick());
  check(where('autoplay'), (await dayOf(page)) === 21, `a double click on Lejátszás magától stopped it on day ${await dayOf(page)}`);
  covered.add('autoplay');

  for (const needed of ['promote', 'next-day', 'edit', 'take-back', 'restart', 'send:Jóváhagyom és elküldöm', 'send:Nem küldöm', 'reply:Nyitva marad', 'reply:Elveszett', 'reply:Megnyertük', 'overpayment:Jóváírásként marad', 'escalate:Még várok']) {
    check('hu rapid', covered.has(needed), `never double-clicked: ${needed}`);
  }
  passes.push(`rapid clicks: ${[...covered].join(', ')}`);
  console.log(`Double-clicked: ${[...covered].join(', ')}.`);
  await context.close();
}

// ---- Reload, back, language switch ----------------------------------------------------------

async function navigation() {
  const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 1440, problems });
  for (let i = 0; i < 3; i++) {
    await nextDay(page);
    performed('next day');
  }
  check('reload', (await dayOf(page)) === 3, 'not on day 3 before the reload');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  await settle(page);
  check('reload', (await dayOf(page)) === 0, `a reload in the middle of the demo opened on day ${await dayOf(page)}`);
  await checkAfter(page, 'reload', 'reload', { focus: false });
  check('reload', (await cardWith(page, /^Mehet magától[?]/)) !== undefined, 'the reloaded demo does not open with the Promotion');
  await act(page, 'reload then next day', 'next day', () => nextDay(page));

  // The language switch is a link: it goes to the English page, and back returns. Its click and
  // forward are checked by what they open, not by pageProblems; they are counted all the same.
  await page.locator('.lang-switch a[hreflang="en"]').click();
  performed('click');
  await page.waitForURL(/en[.]html$/);
  await page.waitForSelector('.header__day-number');
  await settle(page);
  check('language', (await page.evaluate(() => document.documentElement.lang)) === 'en', 'the switch did not open the English page');
  check('language', (await dayOf(page)) === 0, 'the English page did not open on day 0');
  await act(page, 'language then next day', 'next day', () => nextDay(page));
  await page.goBack({ waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  await settle(page);
  check('back', (await page.evaluate(() => document.documentElement.lang)) === 'hu', 'back did not return to the Hungarian page');
  check('back', /index[.]html$/.test(page.url()), `back went to ${page.url()}`);
  await checkAfter(page, 'back', 'back', { focus: false });
  await act(page, 'back then next day', 'next day', () => nextDay(page));
  check('back', (await dayOf(page)) >= 1, 'the page after back does not work');
  await page.goForward({ waitUntil: 'networkidle' });
  performed('forward');
  await page.waitForSelector('.header__day-number');
  check('forward', (await page.evaluate(() => document.documentElement.lang)) === 'en', 'forward did not return to the English page');
  passes.push('navigation');
  await context.close();
}

// ---- The page around the demo: navigation, back to top ----------------------------------------

const ARRIVALS = [...SECTIONS, 'problem'];

/** Checks that a jump to `id` landed: heading in view below the bar, uncovered, focused, the address and aria-current following. */
async function checkArrival(page, where, id, { focus = true, current = true } = {}) {
  const at = await arrival(page, id);
  check(where, at.found, `no section heading for #${id}`);
  if (!at.found) return at;
  check(where, at.inView, `the heading of #${id} is not in view below the bar (top ${at.top}, bar ends ${at.navBottom})`);
  check(where, at.uncovered, `the heading of #${id} is covered at its first line`);
  check(where, at.hash === `#${id}`, `the address says "${at.hash}", not #${id}`);
  if (focus) check(where, at.focused, `focus is not on the heading of #${id}`);
  if (current) check(where, at.current === `#${id}`, `aria-current is on ${at.current}, not #${id}`);
  return at;
}

async function landingPass(file, lang, width) {
  const height = width < 768 ? 844 : 900;
  const { page, context } = await openPage(browser, { base, origin, file, width, height, problems });
  const where = (text) => `${lang} ${width} ${text}`;
  for (const problem of await pageProblems(page)) fail(where('landing'), problem);

  // Exactly the seven sections, in page order: the navigation's links and the page's own sections.
  const hrefs = await page.locator('.site-nav__link').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(where('nav'), SECTIONS.length === 7 && JSON.stringify(hrefs) === JSON.stringify(SECTIONS.map((id) => `#${id}`)), `the links are ${hrefs.join(' ')}`);
  const sections = await page.locator('main > section').evaluateAll((all) => all.map((section) => section.id));
  check(where('nav'), JSON.stringify(sections) === JSON.stringify(['top', ...SECTIONS]), `the page's sections are ${sections.join(' ')}`);
  check(where('nav'), (await page.locator('.site-nav [aria-current]').count()) === 0, 'a link is marked current above the first section');
  check(where('back to top'), await page.locator('.back-to-top').isHidden(), 'the back-to-top button shows on the first screen');
  if (width < 768) {
    const small = await page.locator('.site-nav__link').evaluateAll((links) => links.filter((link) => link.getBoundingClientRect().height < 44).length);
    check(where('nav'), small === 0, `${small} links are lower than 44px`);
  }

  // Every link in page order, then one back up the page.
  for (const id of ARRIVALS) {
    await act(page, where(`nav #${id}`), 'click', () => page.locator(`.site-nav__link[href="#${id}"]`).click());
    await page
      .waitForFunction((id) => document.querySelector('.site-nav [aria-current="location"]')?.getAttribute('href') === `#${id}`, id, { timeout: 3000 })
      .catch(() => undefined);
    await checkArrival(page, where(`nav #${id}`), id);
  }
  // Under reduced motion the jump is instant: the page is where it ends up right after the click.
  await page.locator('.site-nav__link[href="#alternatives"]').click();
  performed('click');
  const right = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(400);
  check(where('reduced motion'), right === (await page.evaluate(() => window.scrollY)), 'the jump was not instant under reduced motion');

  // The brand goes to the top.
  await act(page, where('brand'), 'click', () => page.locator('.site-header__brand').click());
  const top = await checkArrival(page, where('brand'), 'top', { current: false });
  check(where('brand'), top.scrollY === 0, `the brand left the page at ${top.scrollY}px`);

  // Back to top: hidden at the top, shown after about a screen, back to the top with focus.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.locator('.back-to-top').waitFor({ state: 'visible', timeout: 3000 }).catch(() => fail(where('back to top'), 'not shown at the bottom of the page'));
  if (width < 768) {
    // In the demo, the phone's bottom bar is up: the button sits above it.
    await page.locator('#money-heading').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 200));
    await page.waitForFunction(() => document.documentElement.dataset['demoView'] === 'in');
    const overlap = await page.evaluate(() => {
      const a = document.querySelector('.back-to-top').getBoundingClientRect();
      const b = document.querySelector('.header__primary').getBoundingClientRect();
      const fixed = getComputedStyle(document.querySelector('.header__primary')).position === 'fixed';
      return { fixed, overlap: a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right };
    });
    check(where('back to top'), overlap.fixed, 'the next-day button is not at the bottom of the screen inside the demo');
    check(where('back to top'), !overlap.overlap, 'the back-to-top button covers the next-day button');
  }
  await act(page, where('back to top'), 'click', () => page.locator('.back-to-top').click());
  const back = await checkArrival(page, where('back to top'), 'top', { current: false });
  check(where('back to top'), back.scrollY === 0, `back to top stopped at ${back.scrollY}px`);
  await page.locator('.back-to-top').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => fail(where('back to top'), 'still shown at the top'));

  // On a phone the next-day button is not at the bottom of the screen while the visitor reads the introduction.
  if (width < 768) {
    const docked = await page.evaluate(() => getComputedStyle(document.querySelector('.header__primary')).position);
    check(where('bottom bar'), docked !== 'fixed', 'the next-day button floats over the introduction');
  }
  passes.push(`landing ${lang} ${width}`);
  await context.close();
}

async function landingNavigation() {
  for (const [file, lang] of [
    ['index.html', 'hu'],
    ['en.html', 'en'],
  ]) {
    for (const width of [1440, 390]) await landingPass(file, lang, width);
  }
  // With motion allowed: a smooth scroll that still ends on the heading, with focus on it.
  const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 390, height: 844, reducedMotion: 'no-preference', problems });
  for (const id of ['why-us', 'how-it-works']) {
    await page.locator(`.site-nav__link[href="#${id}"]`).click();
    performed('click');
    await scrollSettled(page);
    await checkArrival(page, `hu 390 smooth #${id}`, id);
  }
  passes.push('landing smooth scroll');
  await context.close();

  // A visitor who arrives at a section's address lands on it, after the demo has rendered above it.
  const arrived = await openPage(browser, { base, origin, file: 'en.html#alternatives', width: 1440, problems });
  await settle(arrived.page);
  await scrollSettled(arrived.page);
  await checkArrival(arrived.page, 'en arrival #alternatives', 'alternatives', { focus: false });
  passes.push('arrival at a section address');
  await arrived.context.close();
}

// ---- Hydration: React adopts the static HTML ------------------------------------------------------

/** The page hydrated in place, in the theme the visitor stored, with no layout shift (CLS shows 0). */
async function checkHydration(page, where, theme) {
  const at = await hydration(page);
  check(where, at.captured, 'the static h1 was not caught before the bundle ran');
  check(where, at.sameNode && at.adopted, 'the hero h1 is not the static node: React painted the page again instead of hydrating it');
  check(where, at.theme === theme, `the page's theme is ${at.theme}, not the stored ${theme}`);
  check(where, at.switchChecked === String(theme === 'light'), `the theme switch says aria-checked=${at.switchChecked} in the ${theme} theme`);
  check(where, at.layoutShift < 0.001, `layout shift ${at.layoutShift}, which Lighthouse would not show as 0`);
}

/**
 * Runs a command of ours (shell: npx is a .cmd on Windows), resolving when it succeeds. What it
 * prints goes through this process's own output, so the run file keeps it too. Read as UTF-8
 * text, so a character whose bytes arrive in two chunks still comes through whole.
 */
function run(command, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => process.stdout.write(chunk));
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    // 'close', not 'exit': by then everything the command printed has come through.
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}`))));
  });
}

async function hydrationPass() {
  const files = [
    ['index.html', 'hu'],
    ['en.html', 'en'],
  ];
  for (const [file, lang] of files) {
    for (const theme of ['dark', 'light']) {
      for (const width of [390, 1440]) {
        const where = `hydration ${lang} ${theme} ${width}`;
        const { page, context } = await openPage(browser, { base, origin, file, width, height: width < 768 ? 844 : 900, theme, problems });
        await checkHydration(page, where, theme);
        passes.push(where);
        await context.close();
      }
    }
  }
  // The production build adopts a node whose attributes differ from the first render without a
  // word; React's development build says so on the console, which openPage counts as a problem.
  const folder = join(root, 'node_modules', '.cache', 'e2e-development-build');
  await run(`npx vite build --mode development --outDir "${folder}" --emptyOutDir --logLevel error`, { NODE_ENV: 'development' });
  const bundles = readdirSync(join(folder, 'assets')).filter((name) => name.endsWith('.js'));
  const development = bundles.some((name) => readFileSync(join(folder, 'assets', name), 'utf8').includes('Download the React DevTools'));
  check('hydration development build', development, 'the development build does not carry React’s development bundle');
  const dev = await serve({ folder });
  try {
    for (const [file, lang] of files) {
      for (const theme of ['dark', 'light']) {
        const where = `hydration development ${lang} ${theme}`;
        const { page, context } = await openPage(browser, { base: dev.base, origin: dev.origin, file, width: 1440, theme, problems });
        await checkHydration(page, where, theme);
        passes.push(where);
        await context.close();
      }
    }
  } finally {
    dev.server.close();
  }
}

// ---- The end of the page: back to top beside the footer ------------------------------------------

/** Scrolled to the very end: what of the footer (links, lines of text) the back-to-top button's box covers. */
async function coveredByBackToTop(page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.locator('.back-to-top').waitFor({ state: 'visible', timeout: 3000 });
  return page.evaluate(() => {
    const button = document.querySelector('.back-to-top').getBoundingClientRect();
    const hits = (r) => r.width > 0 && r.height > 0 && r.right > button.left && r.left < button.right && r.bottom > button.top && r.top < button.bottom;
    const footer = document.querySelector('footer');
    const covered = [];
    for (const link of footer.querySelectorAll('a')) {
      if ([...link.getClientRects()].some(hits)) covered.push(`link "${link.textContent.trim()}"`);
    }
    const walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent.trim() === '') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some(hits)) covered.push(`text "${node.textContent.trim().slice(0, 40)}"`);
    }
    const end = document.documentElement.scrollHeight - window.innerHeight;
    return { atEnd: Math.abs(window.scrollY - end) <= 2, covered };
  });
}

async function backToTopAtTheEnd() {
  for (const [file, lang] of [
    ['index.html', 'hu'],
    ['en.html', 'en'],
  ]) {
    for (const width of [360, 768, 1024, 1440, 1920]) {
      const where = `back to top at the end ${lang} ${width}`;
      const { page, context } = await openPage(browser, { base, origin, file, width, height: width < 768 ? 844 : 900, problems });
      const at = await coveredByBackToTop(page);
      check(where, at.atEnd, 'the page did not scroll to its end');
      check(where, at.covered.length === 0, `the button covers ${at.covered.join(', ')}`);
      passes.push(where);
      await context.close();
    }
  }
}

// ---- How it works: the flow diagram ------------------------------------------------------------

/** What the flow diagram is at this width: its stations, nodes, layout and what a reader gets. */
async function flowState(page) {
  return page.evaluate(() => {
    const section = document.getElementById('how-it-works');
    const flow = section?.querySelector('.flow');
    const list = flow?.querySelector(':scope > ol.flow__stations');
    const stops = list ? [...list.children] : [];
    const shown = (el) => {
      const box = el.getBoundingClientRect();
      return getComputedStyle(el).display !== 'none' && box.width > 1 && box.height > 1;
    };
    const nodes = [...(flow?.querySelectorAll('.flow__act') ?? [])].map((node) => {
      const who = node.querySelector('.flow__who');
      const style = who ? getComputedStyle(who) : undefined;
      return {
        who: who?.textContent?.trim() ?? '',
        what: node.querySelector('.flow__what')?.textContent?.trim() ?? '',
        // Read by a screen reader: rendered, not hidden from the tree, not under aria-hidden.
        read: who !== null && style.display !== 'none' && style.visibility !== 'hidden' && who.closest('[aria-hidden="true"]') === null,
        visible: who !== null && shown(who),
      };
    });
    const tops = stops.map((stop) => Math.round(stop.getBoundingClientRect().top));
    const fonts = [...(section?.querySelectorAll('.flow, .flow *, .flow__legend, .flow__legend *') ?? [])].map((el) => getComputedStyle(el).fontFamily);
    const paid = flow?.querySelector('.flow__stop--paid .flow__name');
    // The content box of the section, inside the gutters.
    const inner = section?.querySelector('.landing__inner');
    const innerBox = inner?.getBoundingClientRect();
    const innerStyle = inner ? getComputedStyle(inner) : undefined;
    const contentRight = innerBox ? innerBox.right - Number.parseFloat(innerStyle.paddingRight) : 0;
    const legendTops = [...(section?.querySelectorAll('.flow__legend > .flow__key') ?? [])].map((key) => Math.round(key.getBoundingClientRect().top));
    const probe = document.createElement('span');
    probe.style.color = 'var(--central-ink)';
    document.body.append(probe);
    const centralInk = getComputedStyle(probe).color;
    probe.remove();
    return {
      found: Boolean(list),
      stations: stops.length,
      names: stops.map((stop) => stop.querySelector(':scope > .flow__head > h3.flow__name')?.textContent ?? ''),
      nodes,
      horizontal: tops.length === 5 && tops.every((top) => top === tops[0]),
      vertical: tops.length === 5 && tops.every((top, i) => i === 0 || top > tops[i - 1]),
      lanesShown: [...(flow?.querySelectorAll('.flow__lane') ?? [])].filter(shown).length,
      lanesHidden: [...(flow?.querySelectorAll('.flow__lane') ?? [])].every((lane) => lane.getAttribute('aria-hidden') === 'true'),
      linksHidden: [...(flow?.querySelectorAll('.flow__link') ?? [])].every((link) => link.getAttribute('aria-hidden') === 'true'),
      links: flow?.querySelectorAll('.flow__link').length ?? 0,
      mono: fonts.filter((font) => /Plex Mono/.test(font)).length,
      demoStations: section?.querySelectorAll('.station').length ?? -1,
      paidBorder: paid ? getComputedStyle(paid).borderTopColor : '',
      centralInk,
      overflow: flow ? flow.scrollWidth - flow.clientWidth : -1,
      contentRight: Math.round(contentRight),
      nodeRights: [...(flow?.querySelectorAll('.flow__act') ?? [])].map((node) => Math.round(node.getBoundingClientRect().right)),
      legendTops,
    };
  });
}

/** The legend's lines: how many keys share each line, top to bottom. */
function legendLines(tops) {
  const lines = new Map();
  for (const top of tops) lines.set(top, (lines.get(top) ?? 0) + 1);
  return [...lines.values()];
}

async function flowDiagram() {
  for (const file of ['index.html', 'en.html']) {
    for (const [width, layout] of [
      [1920, 'horizontal'],
      [1440, 'horizontal'],
      [1280, 'horizontal'],
      [1279, 'vertical'],
      [1024, 'vertical'],
      [768, 'vertical'],
      [390, 'vertical'],
      [360, 'vertical'],
    ]) {
      const where = `flow ${file} ${width}`;
      const { page, context } = await openPage(browser, { base, origin, file, width, height: width < 768 ? 844 : 900, problems });
      for (const problem of await pageProblems(page)) fail(where, problem);
      const at = await flowState(page);
      check(where, at.found, 'no ordered list of stations in How it works');
      check(where, at.stations === 5 && at.names.every((name) => name.trim() !== ''), `${at.stations} stations, names: ${at.names.join(', ')}`);
      check(where, at.nodes.length === 11, `${at.nodes.length} nodes, not 11`);
      check(where, at.nodes.every((node) => node.who !== '' && node.what !== '' && node.read), 'a node does not name its actor for a screen reader');
      check(where, at.linksHidden && at.links === 4, `connectors: ${at.links}, all aria-hidden: ${at.linksHidden}`);
      check(where, at.lanesHidden, 'a lane name is not hidden from screen readers (each node names its actor)');
      check(where, at.mono === 0, `${at.mono} elements of the diagram set in mono`);
      check(where, at.demoStations === 0, 'How it works uses the demo money path’s .station class');
      check(where, at.paidBorder === at.centralInk, `the paid node's border is ${at.paidBorder}, not --central-ink ${at.centralInk}`);
      check(where, at.overflow <= 0, `the diagram scrolls sideways by ${at.overflow}px`);
      // One line for all three keys, or one key per line: never one alone under a full line.
      const lines = legendLines(at.legendTops);
      check(where, at.legendTops.length === 3 && (lines.length === 1 || lines.every((n) => n === 1)), `the legend's lines hold ${lines.join(', ')} keys`);
      if (layout === 'horizontal') {
        check(where, at.horizontal, 'the stations are not in one row from 1280px');
        check(where, at.lanesShown === 3, `${at.lanesShown} lane names shown, not 3`);
        check(where, at.nodes.every((node) => !node.visible), 'a node shows its actor although its lane names it');
      } else {
        check(where, at.vertical, 'the stations are not one vertical list below 1280px');
        check(where, at.lanesShown === 0, `${at.lanesShown} lane names shown in the vertical list`);
        check(where, at.nodes.every((node) => node.visible), 'a node in the vertical list does not show its actor');
        check(where, at.nodeRights.every((right) => Math.abs(right - at.contentRight) <= 1), `the nodes end at ${[...new Set(at.nodeRights)].join(', ')}px, the content at ${at.contentRight}px`);
      }
      // What a screen reader gets: the list of stations, each node with its actor's name in it.
      const tree = await page.locator('#how-it-works ol.flow__stations').ariaSnapshot();
      const missing = at.nodes.filter((node) => !tree.includes(`${node.who} ${node.what}`)).map((node) => `${node.who} ${node.what}`);
      check(where, tree.trimStart().startsWith('- list'), 'the stations are not exposed as a list');
      check(where, missing.length === 0, `not read with its actor: ${missing.join('; ')}`);
      passes.push(where);
      await context.close();
    }
  }
}

// ---- Examples, Why this and Contact at every width ------------------------------------------

/** The portfolio site's address, read from the one place the page takes it from. */
const PORTFOLIO_URL = /PORTFOLIO_URL = '([^']+)'/.exec(readFileSync(new URL('../src/ui/site.ts', import.meta.url), 'utf8'))?.[1];

/** The demo cases, the four reasons and the contact block as laid out and marked up right now. */
async function sectionsState(page) {
  return page.evaluate(() => {
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top + window.scrollY), bottom: Math.round(b.bottom + window.scrollY), left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width) };
    };
    const inner = document.querySelector('#examples .landing__inner');
    const innerStyle = inner ? getComputedStyle(inner) : undefined;
    const content = inner ? inner.clientWidth - Number.parseFloat(innerStyle.paddingLeft) - Number.parseFloat(innerStyle.paddingRight) : 0;
    const cases = [...document.querySelectorAll('#examples ul.cases > li.case')].map((item) => {
      const quote = item.querySelector(':scope > figure > blockquote.case__quote');
      const did = item.querySelector(':scope > figure > .case__did');
      const meta = item.querySelector(':scope > figure > figcaption.case__meta');
      return {
        box: box(item),
        quote: quote ? box(quote) : undefined,
        quoteText: quote?.textContent?.trim() ?? '',
        did: did ? box(did) : undefined,
        meta: meta?.textContent?.trim() ?? '',
        metaMono: [...(meta?.querySelectorAll('.num') ?? [])].map((num) => num.textContent),
        links: item.querySelectorAll('a').length,
      };
    });
    const columns = [...document.querySelectorAll('#why-us ul.cols.cols--four > li.col')].map((col) => ({ box: box(col), meta: box(col.querySelector('.col__meta')) }));
    const contact = document.getElementById('contact');
    const probe = document.createElement('span');
    probe.style.color = 'var(--soft)';
    document.body.append(probe);
    const soft = getComputedStyle(probe).color;
    probe.remove();
    const stats = document.querySelector('#problem ul.stats');
    const problemInner = document.querySelector('#problem .landing__inner');
    const problemBox = problemInner.getBoundingClientRect();
    const problemStyle = getComputedStyle(problemInner);
    return {
      figures: {
        items: [...(stats?.querySelectorAll(':scope > li.stat') ?? [])].map((stat) => box(stat)),
        columns: stats ? getComputedStyle(stats).gridTemplateColumns.split(' ').filter((track) => track !== '').length : 0,
        left: Math.round(problemBox.left + Number.parseFloat(problemStyle.paddingLeft)),
        right: Math.round(problemBox.right - Number.parseFloat(problemStyle.paddingRight)),
        captionColours: [...document.querySelectorAll('#problem .stat__caption')].map((caption) => getComputedStyle(caption).color),
        soft,
      },
      content,
      cases,
      examplesLinks: [...document.querySelectorAll('#examples a')].map((a) => a.getAttribute('href')),
      columns,
      contactLinks: [...(contact?.querySelectorAll('a') ?? [])].map((a) => ({ href: a.getAttribute('href'), primary: a.matches('.btn.btn--primary') })),
      contactBlocks: contact ? contact.querySelector('.landing__inner').children.length : 0,
    };
  });
}

const near = (a, b) => Math.abs(a - b) <= 2;

async function landingSections() {
  check('portfolio url', typeof PORTFOLIO_URL === 'string' && PORTFOLIO_URL.startsWith('https://'), `PORTFOLIO_URL read as ${PORTFOLIO_URL}`);
  for (const [file, lang] of [
    ['index.html', 'hu'],
    ['en.html', 'en'],
  ]) {
    for (const width of [360, 390, 768, 1023, 1024, 1440, 1920]) {
      const where = `sections ${lang} ${width}`;
      const { page, context } = await openPage(browser, { base, origin, file, width, height: width < 768 ? 844 : 900, problems });
      for (const problem of await pageProblems(page)) fail(where, problem);
      const at = await sectionsState(page);

      // The problem's two figures: their captions explain, so --soft; from 768px a row of two of their own.
      const figures = at.figures;
      check(where, figures.items.length === 2, `${figures.items.length} figures, not 2`);
      check(where, figures.captionColours.length === 2 && figures.captionColours.every((colour) => colour === figures.soft), `the figure captions are ${figures.captionColours.join(', ')}, not --soft ${figures.soft}`);
      const [one, two] = figures.items;
      if (one && two) {
        if (width >= 768) {
          check(where, figures.columns === 2, `the figures sit on a grid of ${figures.columns} columns, not a row of two`);
          check(where, one.top === two.top && two.left >= one.right, 'the two figures are not side by side');
          check(where, near(one.left, figures.left) && near(two.right, figures.right), `the figures run from ${one.left} to ${two.right}px, the content from ${figures.left} to ${figures.right}px`);
          check(where, near(one.width, two.width), `the figures are ${one.width} and ${two.width}px wide`);
        } else {
          check(where, two.top >= one.bottom && one.left === two.left, 'the figures are not stacked below 768px');
        }
      }

      // Three demo cases, each the customer's words in a blockquote and a meta line with its day in mono.
      const meta = lang === 'hu' ? /^Demóadat · [0-9]+[.] nap$/ : /^Demo data, translated from Hungarian · day [0-9]+$/;
      check(where, at.cases.length === 3, `${at.cases.length} demo cases, not 3`);
      check(where, at.cases.every((c) => c.quote !== undefined && /^[„“].+”$/.test(c.quoteText)), 'a case has no blockquote with the customer’s words in quotation marks');
      check(where, at.cases.every((c) => meta.test(c.meta) && c.metaMono.length === 1), `meta lines: ${at.cases.map((c) => `${c.meta} [${c.metaMono.join()}]`).join('; ')}`);
      // Only the digits in mono: a Hungarian ordinal's period stays in the sans.
      check(where, JSON.stringify(at.cases.map((c) => c.metaMono[0])) === JSON.stringify(['3', '6', '9']), `the cases' mono days are ${at.cases.map((c) => c.metaMono[0]).join(', ')}, not 3, 6 and 9 in order`);
      check(where, at.cases.every((c) => c.links === 0) && JSON.stringify(at.examplesLinks) === '["#demo"]', `links in Examples: ${at.examplesLinks.join(' ')}`);
      const [first, second, third] = at.cases;
      if (first && second && third) {
        if (width >= 1024) {
          // The first case spans the row, its words left and what the system did in the right third.
          check(where, near(first.box.width, at.content), `the first case is ${first.box.width}px wide, the row ${at.content}px`);
          check(where, first.did.left >= first.quote.right && first.did.top < first.quote.bottom, 'the first case does not set what the system did beside the quote');
          check(where, first.did.left - first.box.left > at.content * 0.6, 'what the system did does not start in the right third');
          check(where, second.box.top === third.box.top && second.box.top > first.box.bottom && second.box.left < third.box.left, 'the other two cases do not share the next row');
          check(where, near(second.box.width, third.box.width) && near(second.box.width + third.box.width + 24, at.content), 'the other two cases do not share the row evenly');
        } else {
          check(where, first.box.bottom <= second.box.top && second.box.bottom <= third.box.top, 'the cases are not stacked below 1024px');
          check(where, at.cases.every((c) => near(c.box.width, at.content) && c.box.left === first.box.left), 'a stacked case does not take the full row');
          check(where, first.did.top >= first.quote.bottom, 'in a stacked case what the system did is not under the quote');
        }
      }

      // Why this: four columns across from 1024px, two by two from 768px, stacked below.
      const cols = at.columns;
      check(where, cols.length === 4, `${cols.length} columns in Why this, not 4`);
      if (cols.length === 4) {
        const tops = cols.map((c) => c.box.top);
        const lefts = cols.map((c) => c.box.left);
        if (width >= 1024) {
          check(where, tops.every((top) => top === tops[0]) && lefts.every((left, i) => i === 0 || left > lefts[i - 1]), 'the four reasons are not one row');
          check(where, cols.every((c) => c.meta.bottom === cols[0].meta.bottom), 'the meta lines of the four reasons do not align');
        } else if (width >= 768) {
          check(where, tops[0] === tops[1] && tops[2] === tops[3] && tops[2] > tops[0], 'the four reasons are not two by two');
          check(where, lefts[0] === lefts[2] && lefts[1] === lefts[3] && lefts[1] > lefts[0], 'the two rows of reasons do not share their columns');
          check(where, cols[0].meta.bottom === cols[1].meta.bottom && cols[2].meta.bottom === cols[3].meta.bottom, 'the meta lines in a row of reasons do not align');
        } else {
          check(where, tops.every((top, i) => i === 0 || top > tops[i - 1]) && lefts.every((left) => left === lefts[0]), 'the four reasons are not stacked below 768px');
        }
      }

      // Contact: a heading, one sentence and one primary button, to the portfolio site.
      check(where, at.contactLinks.length === 1 && at.contactLinks[0].primary && at.contactLinks[0].href === PORTFOLIO_URL, `contact links: ${JSON.stringify(at.contactLinks)}`);
      check(where, at.contactBlocks === 3, `the contact block has ${at.contactBlocks} parts, not heading, sentence and button`);
      passes.push(where);
      await context.close();
    }
  }
}

// ---- Without JavaScript ----------------------------------------------------------------------

async function withoutJavaScript() {
  for (const [file, lang, sentence] of [
    ['index.html', 'hu', 'A demó futtatásához JavaScript kell: kapcsold be a böngésződben, és töltsd újra az oldalt.'],
    ['en.html', 'en', 'This demo needs JavaScript: turn it on in your browser and reload the page.'],
  ]) {
    for (const width of [390, 1440]) {
      const where = `no-js ${file} ${width}`;
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: width < 768 ? 844 : 900 } });
      const page = await context.newPage();
      page.on('request', (request) => {
        if (!request.url().startsWith(origin)) fail(where, `request left the server: ${request.url()}`);
      });
      await page.goto(base + file, { waitUntil: 'networkidle' });
      const shown = await page.evaluate(() => {
        const p = document.querySelector('.noscript');
        const style = p ? getComputedStyle(p) : undefined;
        const body = getComputedStyle(document.body);
        return {
          text: p?.innerText.trim() ?? '',
          inDemo: p?.closest('#demo') !== null,
          visible: p !== null && p.getBoundingClientRect().height > 0,
          lang: document.documentElement.lang,
          font: style?.fontFamily ?? '',
          background: body.backgroundColor,
          heroTitle: document.querySelector('h1')?.innerText ?? '',
          demo: document.querySelectorAll('.header__day-number').length,
          links: document.querySelectorAll('.site-nav__link').length,
          // What needs JavaScript is in the static HTML (the running page's first render) but not shown.
          needsScript: [...document.querySelectorAll('.theme-switch, .skip-link, .back-to-top')]
            .filter((el) => el.getClientRects().length > 0)
            .map((el) => el.className),
          parts: ['.theme-switch', '.skip-link', '.back-to-top'].filter((selector) => document.querySelector(selector) !== null).length,
        };
      });
      check(where, shown.parts === 3 && shown.needsScript.length === 0, `shown without JavaScript: ${shown.needsScript.join(', ') || 'none'}; ${shown.parts} of 3 in the HTML`);
      // Tab from the top of the page lands on the brand, not on the skip link to a demo that is not there.
      await page.keyboard.press('Tab');
      const firstStop = await page.evaluate(() => document.activeElement?.className ?? '');
      check(where, firstStop === 'site-header__brand', `the first Tab stop without JavaScript is "${firstStop}"`);
      // The page reads without JavaScript; in the demo's place, the one sentence.
      check(where, shown.text === sentence && shown.visible, `the demo's place says "${shown.text}"`);
      check(where, shown.inDemo, 'the sentence is not in the demo section');
      check(where, shown.lang === lang, `lang is ${shown.lang}`);
      check(where, /Plex Sans/.test(shown.font), `the sentence is not set in the page's font (${shown.font})`);
      check(where, shown.background === 'rgb(17, 24, 28)', `the background is not the page's (${shown.background})`);
      check(where, shown.heroTitle.length > 0, 'the page has no hero title');
      check(where, shown.demo === 0, 'a demo control shows without JavaScript');
      check(where, shown.links === SECTIONS.length, `${shown.links} section links`);
      for (const problem of await pageProblems(page)) fail(where, problem);
      // The section links still jump, below the bar.
      for (const id of ['alternatives', 'problem', 'contact', 'examples', 'demo']) {
        await page.locator(`.site-nav__link[href="#${id}"]`).click();
        performed('click');
        await checkArrival(page, `${where} #${id}`, id, { focus: false, current: false });
      }
      passes.push(where);
      await context.close();
    }
  }
}

// ---- Other places on a site ------------------------------------------------------------------

async function otherPaths() {
  for (const subPath of ['/', '/projects/b/demo/']) {
    const other = await serve({ subPath });
    try {
      for (const file of ['index.html', 'en.html']) {
        const { page, context } = await openPage(browser, { base: other.base, origin: other.origin, file, width: 1024, problems });
        for (const problem of await pageProblems(page)) fail(`${subPath}${file}`, problem);
        await nextDay(page);
        performed('next day');
        check(`${subPath}${file}`, (await dayOf(page)) === 1, 'the demo does not move on');
        const fonts = await page.evaluate(() => document.fonts.check('400 15px "Plex Sans"') && document.fonts.check('500 15px "Plex Mono"'));
        check(`${subPath}${file}`, fonts, 'the fonts did not load');
        passes.push(`served at ${subPath}${file}`);
        await context.close();
      }
    } finally {
      other.server.close();
    }
  }
}

/** What stopped the main body before its end, if anything: the run then ended early. */
let early;
try {
  await hungarianByHand();
  await englishPass();
  await phonePass();
  await rapidClicks();
  await navigation();
  await hydrationPass();
  await landingNavigation();
  await backToTopAtTheEnd();
  await flowDiagram();
  await landingSections();
  await withoutJavaScript();
  await otherPaths();
} catch (error) {
  early = { error };
} finally {
  await browser.close();
  server.close();
}

const total = Object.values(actions).reduce((sum, n) => sum + n, 0);
console.log(`Page actions: ${total} (${Object.entries(actions).map(([kind, n]) => `${kind} ${n}`).join(', ')}).`);
console.log(`Page actions followed by the page check: ${checkedActions.page} of ${total}; focus checked after ${checkedActions.focus} of them.`);
console.log(`Passes and section labels: ${passes.length}.`);
// The early end counts as one problem; it is said once, on its own line, above the verdict.
const failures = problems.length + (early ? 1 : 0);
if (early) runFile.endedEarly(early.error);
if (failures > 0) {
  runFile.verdict(`E2E FAILED (${failures}):`, ...problems.map((problem) => `  ${problem}`));
  process.exitCode = 1;
} else {
  runFile.verdict('E2E PASSED: the static HTML hydrated in place, no console errors or warnings with JavaScript on, no outside requests, no sideways scroll and no lost values at any page check, focus kept after every page action whose focus was checked (counted above: every one followed by the page check but the reload, the back and the double clicks whose first click moves or removes their button), every double click acted once.');
}
