// The demo page in a real browser, end to end, against the built folder served under a
// sub-path. Run with `npm run e2e` (builds first). It plays the three weeks as a visitor
// would, then fails on any console error or warning, any request leaving the server, any
// sideways page scroll, any lost value or raw slot in the page text, and any action after
// which keyboard focus fell back to the page body. Then it double-clicks every kind of action
// (each must happen once), reloads in the middle of a run, follows the language switch and
// the back button, opens the pages with JavaScript off, and serves the same folder at the
// server root and under a second sub-path.

import { chromium } from 'playwright';
import { cardWith, cards, dayOf, nextDay, openPage, pageProblems, settle } from './browser.mjs';
import { serve } from './serve.mjs';

const { server, origin, base } = await serve();
const browser = await chromium.launch();
const problems = [];
const steps = [];

function fail(where, message) {
  problems.push(`${where}: ${message}`);
}

function check(where, condition, message) {
  if (!condition) fail(where, message);
}

/**
 * Runs an action, waits for it to settle, and checks the page after it. `focusKept: false`
 * for a double click whose first click removed the button: the second lands on whatever moved
 * under the pointer, and a click on plain text puts focus on the page body in any browser.
 */
async function act(page, where, action, { focusKept = true } = {}) {
  await action();
  await settle(page);
  for (const problem of await pageProblems(page, { afterAction: focusKept })) fail(where, problem);
  steps.push(where);
}

async function headingOf(card) {
  return card.locator('h3').innerText();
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

  await act(page, where('0, promote'), () => first.getByRole('button', { name: 'Mehet magától' }).click());
  check(where(0), (await cards(page).count()) === 0, 'the Promotion did not leave the list');

  const done = { edit: false, agreed: false, overpayment: false, escalation: false };
  while ((await dayOf(page)) < 21) {
    await act(page, `hu next day from ${await dayOf(page)}`, () => nextDay(page));
    const day = await dayOf(page);

    // A refused edit, then a corrected one, on the first message of the first day that has one.
    const message = !done.edit ? await cardWith(page, /Jóváhagyom és elküldöm/) : undefined;
    if (message) {
      const id = await message.getAttribute('data-proposal');
      await message.getByRole('button', { name: 'Szerkesztem' }).click();
      const body = message.locator('.editor__body');
      await body.click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type(' Kérjük, három napon belül.');
      // Checked while typing, before anything is sent.
      await message.locator('.editor__refusal').waitFor();
      check(where(day), /betűvel írt szám/.test(await message.locator('.editor__refusal').innerText()), 'the live check does not name a number word');
      for (let i = 0; i < ' Kérjük, három napon belül.'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type(' Kérjük, 3 napon belül.');
      await act(page, where(`${day}, refused edit`), () => message.locator('form button[type="submit"]').click());
      const refusal = page.locator(`[data-proposal="${id}"] .editor__refusal`);
      check(where(day), await refusal.isVisible(), 'the refused edit shows no refusal');
      check(where(day), /saját szám áll [(].3.[)]/.test(await refusal.innerText()), 'the refusal does not quote the digit it found');
      check(where(day), (await page.locator(`[data-proposal="${id}"]`).count()) === 1, 'the refused edit left the list');
      // Focus stayed on the send button; back into the text to correct it.
      await page.locator(`[data-proposal="${id}"] .editor__body`).click();
      await page.keyboard.press('Control+End');
      for (let i = 0; i < ' Kérjük, 3 napon belül.'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type(' Kérjük, mihamarabb rendezze.');
      await act(page, where(`${day}, corrected edit`), () => page.locator(`[data-proposal="${id}"] form button[type="submit"]`).click());
      check(where(day), (await page.locator(`.proposal-list > li:not(.is-leaving) > [data-proposal="${id}"]`).count()) === 0, 'the corrected edit did not go out');
      check(where(day), /Szerkesztve hagytad jóvá/.test(await page.locator('.ledger').innerText()), 'the Ledger does not say the edit was approved');
      done.edit = true;
    }

    const overpayment = await cardWith(page, /^Túlfizetés/);
    if (overpayment) {
      await act(page, where(`${day}, overpayment`), () => overpayment.getByRole('button', { name: 'Visszautalom' }).click());
      done.overpayment = true;
    }

    const counter = await cardWith(page, /reggelizőterem/);
    if (counter && !done.agreed) {
      await counter.locator('summary').click();
      await counter.getByLabel('Megegyezett nettó összeg').fill('527 760');
      await counter.locator('.agreed__sums').getByText(/670.255.Ft/).waitFor();
      await act(page, where(`${day}, agreed Amount`), () => counter.getByRole('button', { name: 'Megnyertük' }).click());
      check(where(day), /megegyezett nettó 527.760.Ft/.test(await page.locator('.ledger').innerText()), 'the Ledger does not record the agreed net Amount');
      done.agreed = true;
    }

    const escalation = await cardWith(page, /^Lejárt számla: mi legyen vele/);
    if (escalation) {
      await act(page, where(`${day}, escalation`), () => escalation.getByRole('button', { name: 'Átadom behajtásra' }).click());
      done.escalation = true;
    }

    // A mix: approve the first message waiting, keep the first reply open on even days.
    const send = await cardWith(page, /Jóváhagyom és elküldöm/);
    if (send) await act(page, where(`${day}, approve`), () => send.getByRole('button', { name: 'Jóváhagyom és elküldöm' }).click());
    const reply = day % 2 === 0 ? await cardWith(page, /^Válasz, amely döntést kér/) : undefined;
    if (reply) await act(page, where(`${day}, keep open`), () => reply.getByRole('button', { name: 'Nyitva marad' }).click());
    const promote = await cardWith(page, /^Mehet magától[?]/);
    if (promote) await act(page, where(`${day}, promote`), () => promote.getByRole('button', { name: 'Mehet magától' }).click());
  }

  for (const [what, did] of Object.entries(done)) check('hu by hand', did, `never got to: ${what}`);
  check('hu day 21', await page.locator('#closing').isVisible(), 'no closing summary after day 21');
  check('hu day 21', /A három hét számokban/.test(await page.locator('#closing').innerText()), 'the closing summary has no heading');

  // The one-Quote filter, and a sent message opened in place.
  await page.locator('.ledger select').selectOption('Q-06');
  const opened = page.locator('.entry__message summary').first();
  await act(page, 'hu filter Q-06', () => opened.click());
  check('hu filter', await page.locator('.entry__message[open] .slot').first().isVisible(), 'the opened message marks no slot');

  // Start again, then let it play by itself to the end.
  await act(page, 'hu restart', () => page.locator('.header__primary .btn').click());
  check('hu restart', (await dayOf(page)) === 0, 'restart did not go back to day 0');
  await act(page, 'hu autoplay', () => page.getByRole('button', { name: 'Lejátszás magától' }).click());
  check('hu autoplay', (await dayOf(page)) === 21, `autoplay stopped on day ${await dayOf(page)}`);
  check('hu autoplay', await page.locator('#closing').isVisible(), 'no closing summary after autoplay');
  await context.close();
}

// ---- The English page: a shorter pass ------------------------------------------------------

async function englishPass() {
  const { page, context } = await openPage(browser, { base, origin, file: 'en.html', width: 1440, problems });
  for (const problem of await pageProblems(page)) fail('en 1440', problem);
  check('en', await page.getByText('are Hungarian demo data').isVisible(), 'the English page does not say the data is Hungarian');
  check('en', (await headingOf(cards(page).first())) === 'Let it go alone?', 'the first English Proposal is not the Promotion');
  await act(page, 'en promote', () => cards(page).first().getByRole('button', { name: 'Let it go alone' }).click());
  for (let i = 0; i < 3; i++) await act(page, `en next day ${i + 1}`, () => nextDay(page));
  const send = await cardWith(page, /Approve and send/);
  if (send) await act(page, 'en approve', () => send.getByRole('button', { name: 'Approve and send' }).click());
  check('en', (await dayOf(page)) === 3, 'the English page is not on day 3');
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
  await act(page, 'hu 390 promote', () => cards(page).first().getByRole('button', { name: 'Mehet magától' }).click());
  for (let i = 0; i < 3; i++) await act(page, `hu 390 next day ${i + 1}`, () => nextDay(page));
  const send = await cardWith(page, /Jóváhagyom és elküldöm/);
  if (send) await act(page, 'hu 390 approve', () => send.getByRole('button', { name: 'Jóváhagyom és elküldöm' }).click());
  for (const tab of ['briefing', 'ledger', 'proposals']) {
    await act(page, `hu 390 tab ${tab}`, () => page.locator(`#${tab}-tab`).click());
  }
  // The whole Ledger, every customer name and job title of the Cast, at the narrowest width.
  await act(page, 'hu 390 ledger tab', () => page.locator('#ledger-tab').click());
  await act(page, 'hu 390 earlier days', () => page.locator('.ledger__more').click());
  for (const width of [360, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const problem of await pageProblems(page)) fail(`hu ${width} whole ledger`, problem);
  }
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
  await act(page, where, () => card.getByRole('button', { name: buttonName, exact: true }).dblclick(), { focusKept: false });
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
  while ((await dayOf(page)) < 21) {
    const day = await dayOf(page);
    // Into the last day the button itself is replaced (by "Újrakezdés", beside a new sentence),
    // so the second click may land on text; before that the same button stays under the pointer.
    await act(page, where(`next day from ${day}`), () => page.locator('[data-primary="next-day"]').dblclick(), { focusKept: day + 1 < 21 });
    check(where(`next day from ${day}`), (await dayOf(page)) === day + 1, `a double click moved from day ${day} to day ${await dayOf(page)}`);
    covered.add('next-day');

    // Each kind of Decision, each verdict, by a double click, in turn over the days.
    for (const [kind, pattern, names] of verdicts) {
      const card = await cardWith(page, pattern);
      if (!card) continue;
      const name = names[used[kind] % names.length];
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
        check(where('edit'), await message.locator('.editor__body').isVisible(), 'a double click on Szerkesztem did not leave the editor open');
        await message.locator('.editor__body').click();
        await page.keyboard.press('Control+End');
        await page.keyboard.type(' Köszönjük.');
        const before = await cardIds(page);
        await act(page, where('edit send'), () => message.locator('form button[type="submit"]').dblclick(), { focusKept: false });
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
        await act(page, where('take back'), () => takeBack.dblclick(), { focusKept: false });
        check(where('take back'), (await page.locator('.approval__action').count()) === alone - 1, 'a double click took back more than one Category');
        covered.add('take-back');
      }
    }
  }

  // Start again twice in a row: one fresh run on day 0, working.
  await act(page, where('restart'), () => page.locator('.header__primary .btn').dblclick());
  check(where('restart'), (await dayOf(page)) === 0, 'a double click on Újrakezdés did not land on day 0');
  await act(page, where('after restart'), () => nextDay(page));
  check(where('after restart'), (await dayOf(page)) === 1, 'the restarted demo does not move on');
  covered.add('restart');

  // The switches and toggles: a double click is one press, not two that cancel out.
  const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await act(page, where('theme switch'), () => page.locator('.theme-switch').dblclick());
  const themeAfter = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check(where('theme switch'), themeAfter !== themeBefore, `a double click left the theme at ${themeAfter}`);
  await act(page, where('theme switch back'), () => page.locator('.theme-switch').click());
  covered.add('theme');
  // The opened days push the toggle down the page, so the second click lands on Ledger text.
  await act(page, where('earlier days'), () => page.locator('.ledger__more').dblclick(), { focusKept: false });
  check(where('earlier days'), (await page.locator('.ledger__more').getAttribute('aria-expanded')) === 'true', 'a double click did not leave the earlier days open');
  covered.add('ledger-toggle');
  await act(page, where('autoplay'), () => page.getByRole('button', { name: 'Lejátszás magától' }).dblclick());
  check(where('autoplay'), (await dayOf(page)) === 21, `a double click on Lejátszás magától stopped it on day ${await dayOf(page)}`);
  covered.add('autoplay');

  for (const needed of ['promote', 'next-day', 'edit', 'take-back', 'restart', 'send:Jóváhagyom és elküldöm', 'send:Nem küldöm', 'reply:Nyitva marad', 'reply:Elveszett', 'reply:Megnyertük', 'overpayment:Jóváírásként marad', 'escalate:Még várok']) {
    check('hu rapid', covered.has(needed), `never double-clicked: ${needed}`);
  }
  steps.push(`rapid clicks: ${[...covered].join(', ')}`);
  console.log(`Double-clicked: ${[...covered].join(', ')}.`);
  await context.close();
}

// ---- Reload, back, language switch ----------------------------------------------------------

async function navigation() {
  const { page, context } = await openPage(browser, { base, origin, file: 'index.html', width: 1440, problems });
  for (let i = 0; i < 3; i++) await nextDay(page);
  check('reload', (await dayOf(page)) === 3, 'not on day 3 before the reload');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  await settle(page);
  check('reload', (await dayOf(page)) === 0, `a reload in the middle of the demo opened on day ${await dayOf(page)}`);
  for (const problem of await pageProblems(page)) fail('reload', problem);
  check('reload', (await cardWith(page, /^Mehet magától[?]/)) !== undefined, 'the reloaded demo does not open with the Promotion');
  await act(page, 'reload then next day', () => nextDay(page));
  steps.push('reload');

  // The language switch is a link: it goes to the English page, and back returns.
  await page.locator('.lang-switch a[hreflang="en"]').click();
  await page.waitForURL(/en[.]html$/);
  await page.waitForSelector('.header__day-number');
  await settle(page);
  check('language', (await page.evaluate(() => document.documentElement.lang)) === 'en', 'the switch did not open the English page');
  check('language', (await dayOf(page)) === 0, 'the English page did not open on day 0');
  await act(page, 'language then next day', () => nextDay(page));
  await page.goBack({ waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  await settle(page);
  check('back', (await page.evaluate(() => document.documentElement.lang)) === 'hu', 'back did not return to the Hungarian page');
  check('back', /index[.]html$/.test(page.url()), `back went to ${page.url()}`);
  for (const problem of await pageProblems(page)) fail('back', problem);
  await act(page, 'back then next day', () => nextDay(page));
  check('back', (await dayOf(page)) >= 1, 'the page after back does not work');
  await page.goForward({ waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  check('forward', (await page.evaluate(() => document.documentElement.lang)) === 'en', 'forward did not return to the English page');
  steps.push('language switch, back, forward');
  await context.close();
}

// ---- Without JavaScript ----------------------------------------------------------------------

async function withoutJavaScript() {
  for (const [file, lang, sentence] of [
    ['index.html', 'hu', 'A demó futtatásához JavaScript kell: kapcsold be a böngésződben, és töltsd újra az oldalt.'],
    ['en.html', 'en', 'This demo needs JavaScript: turn it on in your browser and reload the page.'],
  ]) {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('request', (request) => {
      if (!request.url().startsWith(origin)) fail(`no-js ${file}`, `request left the server: ${request.url()}`);
    });
    await page.goto(base + file, { waitUntil: 'networkidle' });
    const shown = await page.evaluate(() => {
      const p = document.querySelector('.noscript');
      const style = p ? getComputedStyle(p) : undefined;
      const body = getComputedStyle(document.body);
      return {
        text: document.body.innerText.trim(),
        lang: document.documentElement.lang,
        font: style?.fontFamily ?? '',
        background: body.backgroundColor,
        color: style?.color ?? '',
      };
    });
    check(`no-js ${file}`, shown.text === sentence, `says "${shown.text}"`);
    check(`no-js ${file}`, shown.lang === lang, `lang is ${shown.lang}`);
    check(`no-js ${file}`, /Plex Sans/.test(shown.font), `the sentence is not set in the page's font (${shown.font})`);
    check(`no-js ${file}`, shown.background === 'rgb(17, 24, 28)', `the background is not the page's (${shown.background})`);
    steps.push(`no-js ${file}`);
    await context.close();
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
        check(`${subPath}${file}`, (await dayOf(page)) === 1, 'the demo does not move on');
        const fonts = await page.evaluate(() => document.fonts.check('400 15px "Plex Sans"') && document.fonts.check('500 15px "Plex Mono"'));
        check(`${subPath}${file}`, fonts, 'the fonts did not load');
        steps.push(`served at ${subPath}${file}`);
        await context.close();
      }
    } finally {
      other.server.close();
    }
  }
}

try {
  await hungarianByHand();
  await englishPass();
  await phonePass();
  await rapidClicks();
  await navigation();
  await withoutJavaScript();
  await otherPaths();
} catch (error) {
  fail('run', error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await browser.close();
  server.close();
}

console.log(`${steps.length} actions checked.`);
if (problems.length > 0) {
  console.log(`E2E FAILED (${problems.length}):`);
  for (const problem of problems) console.log(`  ${problem}`);
  process.exitCode = 1;
} else {
  console.log('E2E PASSED: no console errors or warnings, no outside requests, no sideways scroll, no lost values, focus kept after every action (except where a double click’s second click lands on plain text), every double click acted once.');
}
