// What the browser checks share: opening a page of the built demo with every problem the
// page could show collected, and driving it the way a visitor does.

/** Text that must never reach the visitor: a lost value, a broken number, a raw slot. */
export const BAD_TEXT = /undefined|NaN|[[]object|[{][a-zA-Z]+[}]/;

/**
 * Opens `file` under `base` in a fresh context. Every console error or warning, page error,
 * failed response and request that leaves `origin` is pushed onto `problems`.
 */
export async function openPage(browser, { base, origin, file, width, height = 900, theme = 'dark', reducedMotion = 'reduce', problems }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion });
  await context.addInitScript((value) => {
    try {
      window.localStorage.setItem('theme', value);
    } catch {}
  }, theme);
  await context.addInitScript(watchHydration);
  const page = await context.newPage();
  const label = `${file} ${width} ${theme}`;
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`${label}: console ${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`${label}: page error: ${error.message}`));
  page.on('request', (request) => {
    if (!request.url().startsWith(origin)) problems.push(`${label}: request left the server: ${request.url()}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${label}: ${response.status()} ${response.url()}`);
  });
  await page.goto(base + file, { waitUntil: 'networkidle' });
  await page.waitForSelector('.header__day-number');
  await page.evaluate(() => document.fonts.ready);
  return { page, context, label };
}

/**
 * Runs in the page before any of its scripts: keeps the hero's h1 from the static HTML as the
 * parser inserts it, before the bundle runs, and adds up every layout shift (as CLS does).
 */
function watchHydration() {
  window.__layoutShift = 0;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__layoutShift += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  const observer = new MutationObserver(() => {
    const h1 = document.querySelector('#root h1');
    if (!h1) return;
    window.__staticH1 = h1;
    // React marks the nodes it owns with keys of its own; none yet, so this is the static node.
    window.__staticH1HadReact = Object.keys(h1).some((key) => key.startsWith('__react'));
    observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
}

/**
 * Whether React hydrated the static HTML instead of painting the page again: the hero's h1 is
 * the node the static HTML had before the bundle ran, now owned by React. Also the layout
 * shift so far and the theme switch's state against the page's theme.
 */
export async function hydration(page) {
  return page.evaluate(() => {
    const h1 = document.querySelector('#root h1');
    return {
      captured: window.__staticH1 !== undefined && window.__staticH1HadReact === false,
      sameNode: h1 !== null && h1 === window.__staticH1,
      adopted: h1 !== null && Object.keys(h1).some((key) => key.startsWith('__reactFiber')),
      layoutShift: window.__layoutShift ?? Number.NaN,
      theme: document.documentElement.getAttribute('data-theme'),
      switchChecked: document.querySelector('.theme-switch')?.getAttribute('aria-checked') ?? null,
    };
  });
}

/** Waits until no command runs and the list has closed up after a Decision. */
export async function settle(page) {
  // The demo carries data-busy; it sits in its section of the page, inside <main>.
  await page.waitForFunction(() => document.querySelector('[data-busy]')?.dataset['busy'] === 'false', null, { timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector('.is-leaving'));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

export async function dayOf(page) {
  const text = await page.locator('.header__day-number').innerText();
  const match = /-?[0-9]+/.exec(text);
  return match ? Number(match[0]) : Number.NaN;
}

/** Presses the primary "next day" button and waits for the day to be played. */
export async function nextDay(page) {
  const before = await dayOf(page);
  await page.locator('[data-primary="next-day"]').click();
  await page.waitForFunction((day) => {
    const text = document.querySelector('.header__day-number')?.textContent ?? '';
    return !text.startsWith(`${day}.`) && !text.endsWith(` ${day}`);
  }, before);
  await settle(page);
}

/** The visible Proposal cards, top to bottom. */
export function cards(page) {
  return page.locator('.proposal-list > li:not(.is-leaving) > article[data-proposal]');
}

/** The first card whose text matches, or undefined. */
export async function cardWith(page, pattern) {
  const all = cards(page);
  const count = await all.count();
  for (let i = 0; i < count; i++) {
    const card = all.nth(i);
    if (pattern.test(await card.innerText())) return card;
  }
  return undefined;
}

/** The page's sections in page order: the navigation's targets, one id set for both languages. */
export const SECTIONS = ['problem', 'how-it-works', 'examples', 'demo', 'alternatives', 'why-us', 'contact'];

/**
 * Where a section's heading is after a jump to it: on screen and below the sticky bar, not
 * covered by anything at its first line, whether it has focus, the address, and which link the
 * navigation marks with aria-current. `top` is the hero.
 */
export async function arrival(page, id) {
  return page.evaluate((id) => {
    const heading = document.getElementById(id)?.querySelector('[data-section-heading]');
    if (!heading) return { found: false };
    const box = heading.getBoundingClientRect();
    const bar = document.querySelector('.site-header');
    const sticky = bar && ['sticky', 'fixed'].includes(getComputedStyle(bar).position);
    const navBottom = sticky ? bar.getBoundingClientRect().bottom : 0;
    const hit = document.elementFromPoint(box.left + 4, box.top + Math.min(8, box.height / 2));
    return {
      found: true,
      top: Math.round(box.top),
      navBottom: Math.round(navBottom),
      inView: box.top >= navBottom - 1 && box.bottom <= window.innerHeight,
      uncovered: hit !== null && (hit === heading || heading.contains(hit)),
      focused: document.activeElement === heading,
      hash: window.location.hash,
      scrollY: Math.round(window.scrollY),
      current: document.querySelector('.site-nav [aria-current="location"]')?.getAttribute('href') ?? null,
    };
  }, id);
}

/** Waits until the page stops scrolling (a smooth scroll has ended). */
export async function scrollSettled(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        let last = -1;
        let still = 0;
        const tick = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still >= 10) resolve(undefined);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

/** What is wrong with the page right now: sideways scroll, bad text, focus lost to the body. */
export async function pageProblems(page, { afterAction = false } = {}) {
  return page.evaluate(
    ({ bad, afterAction }) => {
      const found = [];
      const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (overflow > 0) found.push(`page scrolls sideways by ${overflow}px`);
      const text = document.body.innerText;
      const match = new RegExp(bad).exec(text);
      if (match) found.push(`page text shows "${match[0]}" near "${text.slice(Math.max(0, match.index - 40), match.index + 40)}"`);
      // Text wider than its own box: a long job title or customer name that does not wrap.
      for (const element of document.querySelectorAll('main *, header *')) {
        const style = getComputedStyle(element);
        if (style.display === 'inline' || style.display === 'contents' || element.clientWidth === 0) continue;
        if (style.overflowX !== 'visible' || element.closest('.money__scroll, .tabs')) continue;
        if (element.scrollWidth > element.clientWidth + 1) {
          found.push(`text overflows its box: <${element.tagName.toLowerCase()} class="${element.className}"> by ${element.scrollWidth - element.clientWidth}px`);
          break;
        }
      }
      if (afterAction && (document.activeElement === null || document.activeElement === document.body)) {
        found.push('focus fell back to the page body');
      }
      return found;
    },
    { bad: BAD_TEXT.source, afterAction },
  );
}
