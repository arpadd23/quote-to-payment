// The Open Graph images (1200 by 630), captured from the running demo, not drawn: the built
// page served under a sub-path, played to a good day, the first screen as a visitor sees it.
// Run with `npm run build && node design/og-image.mjs`. Writes public/og-image.png (Hungarian)
// and public/og-image-en.png (English); build again afterwards so dist carries them.

import { join } from 'node:path';
import { chromium } from 'playwright';
import { dayOf, nextDay, openPage, settle } from './browser.mjs';
import { root, serve } from './serve.mjs';

/** A day with money arriving and decisions waiting: payments on the path, Proposals in the list. */
const DAY = Number(process.argv[2] ?? 10);

const { server, origin, base } = await serve();
const browser = await chromium.launch();
const problems = [];
try {
  for (const [file, name] of [
    ['index.html', 'og-image.png'],
    ['en.html', 'og-image-en.png'],
  ]) {
    const { page, context } = await openPage(browser, { base, origin, file, width: 1200, height: 630, problems });
    // Played the Cast's way (each morning the Cast's Approver decides), so the picture shows a
    // business being run, not a pile of untouched Proposals; paused the day before, then the
    // last day by hand, so that day's Proposals are waiting.
    const autoplay = page.locator('.header__actions .btn--quiet').first();
    await autoplay.click();
    await page.waitForFunction(
      (day) => Number(/-?[0-9]+/.exec(document.querySelector('.header__day-number')?.textContent ?? '')?.[0]) >= day,
      DAY - 1,
      { timeout: 120_000 },
    );
    // Pausing finishes the step under way; settle waits until nothing plays or runs.
    await autoplay.click();
    await settle(page);
    while ((await dayOf(page)) < DAY) await nextDay(page);
    await page.mouse.move(4, 620);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await settle(page);
    const path = join(root, 'public', name);
    await page.screenshot({ path, clip: { x: 0, y: 0, width: 1200, height: 630 } });
    console.log(`saved ${path} (day ${await dayOf(page)})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (problems.length > 0) {
  console.log(`PROBLEMS (${problems.length}):`);
  for (const problem of problems) console.log(`  ${problem}`);
  process.exitCode = 1;
}
