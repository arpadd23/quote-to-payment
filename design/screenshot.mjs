// Captures the running demo in real states, and the component showcase, from the built
// folder served under a sub-path. Run with `npm run screenshots` (builds first). PNGs go to
// design/screenshots/, and the quality pass's (day 1 at six widths, days 0, 1 and 21 in both
// themes) to design/quality/.
//
// Besides the pictures it reports, for every page: console errors and warnings, any request
// that left the local server, fonts that did not load, more than one h1, lost values in the
// page text, and sideways page scroll at 360, 390, 768, 1024, 1440 and 1920.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { cardWith, dayOf, nextDay, openPage, pageProblems, settle } from './browser.mjs';
import { root, serve } from './serve.mjs';

const out = join(root, 'design', 'screenshots');
const { server, origin, base } = await serve();
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const problems = [];
const saved = [];

async function open(file, { width, theme = 'dark', height = 900 }) {
  const opened = await openPage(browser, { base, origin, file, width, height, theme, problems });
  const { page, label } = opened;
  const check = await page.evaluate(() => ({
    sans: document.fonts.check('400 15px "Plex Sans"') && document.fonts.check('600 15px "Plex Sans"'),
    mono: document.fonts.check('500 15px "Plex Mono"'),
    theme: document.documentElement.getAttribute('data-theme'),
    h1: document.querySelectorAll('h1').length,
  }));
  if (!check.sans || !check.mono) problems.push(`${label}: fonts not loaded (sans ${check.sans}, mono ${check.mono})`);
  if (check.theme !== theme) problems.push(`${label}: theme is ${check.theme}, expected ${theme}`);
  if (file !== 'showcase.html' && check.h1 !== 1) problems.push(`${label}: ${check.h1} h1 elements`);
  return opened;
}

async function inspect(page, label) {
  for (const problem of await pageProblems(page)) problems.push(`${label}: ${problem}`);
}

/** A full-page capture with the viewport grown to the page, so fixed elements sit where they would. */
async function capturePage(page, name) {
  const { width, height } = page.viewportSize();
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: full });
  const path = join(out, `${name}.png`);
  await page.screenshot({ path });
  await page.setViewportSize({ width, height });
  saved.push(path);
}

async function captureElement(locator, name) {
  await locator.scrollIntoViewIfNeeded();
  const path = join(out, `${name}.png`);
  await locator.screenshot({ path });
  saved.push(path);
}

async function playTo(page, day) {
  while ((await dayOf(page)) < day) await nextDay(page);
}

const pages = { hu: 'index.html', en: 'en.html' };

// Day 0 as the visitor arrives, and day 1 with its Proposals.
{
  const { page, context, label } = await open(pages.hu, { width: 1440 });
  await inspect(page, `${label} day 0`);
  await capturePage(page, 'page-hu-dark-1440-day0');
  await nextDay(page);
  await inspect(page, `${label} day 1`);
  await capturePage(page, 'page-hu-dark-1440-day1');

  // A message in the edit state, with the Number guard's refusal.
  const message = await cardWith(page, /Jóváhagyom és elküldöm/);
  await message.getByRole('button', { name: 'Szerkesztem' }).click();
  await message.locator('.editor__body').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' Kérjük, 3 napon belül rendezze.');
  await message.locator('form button[type="submit"]').click();
  await settle(page);
  await message.locator('.editor__refusal').waitFor();
  await captureElement(message, 'state-edit-refused-hu-dark-1440');

  // Day 3: the hostile Reply.
  await page.locator('.editor button[type="button"]').first().click();
  await playTo(page, 3);
  const hostile = await cardWith(page, /RENDSZERÜZENET/);
  await captureElement(hostile, 'state-hostile-reply-hu-dark-1440');

  // Day 9: a counter-offer at ten percent off, with the agreed net Amount previewed.
  await playTo(page, 9);
  const counter = await cardWith(page, /reggelizőterem/);
  await counter.locator('summary').click();
  await counter.getByLabel('Megegyezett nettó összeg').fill('527 760');
  await counter.locator('.agreed__sums').getByText(/670.255.Ft/).waitFor();
  await captureElement(counter, 'state-agreed-preview-hu-dark-1440');

  // The Ledger following one Quote, with a sent message open.
  await page.locator('.ledger select').selectOption('Q-06');
  await page.locator('.entry__message summary').first().click();
  await captureElement(page.locator('.region--ledger .ledger'), 'state-ledger-filtered-hu-dark-1440');
  await inspect(page, `${label} day 9`);
  await context.close();
}

// The closing summary, after the demo played itself to the end.
{
  const { page, context, label } = await open(pages.hu, { width: 1440 });
  await page.getByRole('button', { name: 'Lejátszás magától' }).click();
  await settle(page);
  await inspect(page, `${label} day 21`);
  await capturePage(page, 'page-hu-dark-1440-day21');
  await captureElement(page.locator('#closing'), 'state-closing-hu-dark-1440');
  await context.close();
}

// Day 1 at a phone width, in the light theme, and on the English page.
for (const [file, name, options] of [
  [pages.hu, 'page-hu-dark-390-day1', { width: 390, height: 844 }],
  [pages.hu, 'page-hu-light-1440-day1', { width: 1440, theme: 'light' }],
  [pages.en, 'page-en-dark-1440-day1', { width: 1440 }],
]) {
  const { page, context, label } = await open(file, options);
  await nextDay(page);
  await inspect(page, label);
  await capturePage(page, name);
  // Every width the design system names, plus the narrowest and widest, without sideways scroll.
  if (options.width === 1440) {
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await inspect(page, `${label} at ${width}`);
    }
  }
  await context.close();
}

// The quality pass (design/quality/): day 1 in dark at every width the checks name, each
// opened at that width (not resized after), and days 0, 1 and 21 in both themes.
{
  const quality = join(root, 'design', 'quality');
  await mkdir(quality, { recursive: true });
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    const { page, context, label } = await open(pages.hu, { width, height: width < 768 ? 844 : 900 });
    await nextDay(page);
    await inspect(page, `${label} day 1`);
    const full = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height: full });
    const path = join(quality, `responsive-hu-dark-${width}-day1.png`);
    await page.screenshot({ path });
    saved.push(path);
    await context.close();
  }
  for (const theme of ['dark', 'light']) {
    const { page, context, label } = await open(pages.hu, { width: 1440, theme });
    const shoot = async (day) => {
      await inspect(page, `${label} day ${day}`);
      const { width, height } = page.viewportSize();
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height: full });
      const path = join(quality, `last-pass-hu-${theme}-1440-day${day}.png`);
      await page.screenshot({ path });
      await page.setViewportSize({ width, height });
      saved.push(path);
    };
    await shoot(0);
    await nextDay(page);
    await shoot(1);
    await page.getByRole('button', { name: 'Lejátszás magától' }).click();
    await settle(page);
    await shoot(21);
    await context.close();
  }
}

for (const theme of ['dark', 'light']) {
  const { page, context } = await open('showcase.html', { width: 1440, theme });
  await capturePage(page, `showcase-${theme}-1440`);
  await context.close();
}

await browser.close();
server.close();

for (const path of saved) console.log(`saved ${path}`);
if (problems.length > 0) {
  console.log(`PROBLEMS (${problems.length}):`);
  for (const problem of problems) console.log(`  ${problem}`);
  process.exitCode = 1;
} else {
  console.log('No console errors, no outside requests, fonts loaded, no lost values, no sideways page scroll at 360 to 1920.');
}
