// Screenshots and checks for the style tile. Serve the project root first, on its own port:
//   npx vite --port 5181 --strictPort        (from the project root)
//   node design/style-tile/shoot.mjs <outDir> [--check]
// Writes tile-<width>-<theme>.png for 1440 and 390 in both themes, and flow-a-1440.png and
// flow-b-1440.png (dark, cropped to the diagram). --check adds 768 and 1024 for a look.
// Prints: problems (console, requests off the server, 4xx), text under 14px, every text in
// --muted, sideways scroll, h1 count, fonts, and the WCAG contrast of the pairs the spec names.

import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const ORIGIN = 'http://localhost:5181';
const URL_TILE = ORIGIN + '/design/style-tile/';
const out = process.argv[2];
if (!out || out.startsWith('--')) throw new Error('Usage: node shoot.mjs <outDir> [--check]');
const extra = process.argv.includes('--check');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const problems = [];

async function open(width, theme) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const label = `${width} ${theme}`;
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${label}: console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label}: page error: ${e.message}`));
  page.on('request', (r) => {
    if (!r.url().startsWith(ORIGIN)) problems.push(`${label}: request left the server: ${r.url()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${label}: ${r.status()} ${r.url()}`);
  });
  await page.goto(URL_TILE, { waitUntil: 'networkidle' });
  if (theme === 'light') await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { page, context, label };
}

async function inspect(page, label) {
  const report = await page.evaluate(() => {
    const muted = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
    const probe = document.createElement('span');
    probe.style.color = muted;
    document.body.append(probe);
    const mutedRgb = getComputedStyle(probe).color;
    probe.remove();
    const small = [];
    const inMuted = new Set();
    for (const el of document.body.querySelectorAll('*')) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
      if (!own) continue;
      const style = getComputedStyle(el);
      if (style.position === 'absolute' && style.clipPath !== 'none') continue; // visually hidden
      if (el.closest('[hidden]')) continue;
      const size = parseFloat(style.fontSize);
      if (size < 14) small.push(`${size.toFixed(2)}px "${own.slice(0, 40)}"`);
      if (style.color === mutedRgb) inMuted.add(own.slice(0, 70));
    }
    const overflowX = document.documentElement.scrollWidth > window.innerWidth;
    const clipped = [...document.querySelectorAll('.flow__name, .flow__act, .col__title, .case__quote')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent.trim().slice(0, 30));
    const display = document.querySelector('.specimen__sample--display');
    const lines = Math.round(display.getBoundingClientRect().height / parseFloat(getComputedStyle(display).lineHeight));
    // The width of the opening „ in em, for the hanging quote.
    const quote = document.querySelector('.case__quote p');
    const range = document.createRange();
    range.setStart(quote.firstChild, 0);
    range.setEnd(quote.firstChild, 1);
    const markEm = range.getBoundingClientRect().width / parseFloat(getComputedStyle(quote).fontSize);
    return {
      h1: document.querySelectorAll('h1').length,
      fonts: document.fonts.check('500 24px "Plex Sans"') && document.fonts.check('400 17px "Plex Sans"') && document.fonts.check('500 14px "Plex Mono"'),
      small,
      inMuted: [...inMuted],
      overflowX,
      clipped,
      displayLines: lines,
      markEm: markEm.toFixed(3),
    };
  });
  if (report.h1 !== 1) problems.push(`${label}: ${report.h1} h1`);
  if (!report.fonts) problems.push(`${label}: Plex not loaded`);
  if (report.small.length) problems.push(`${label}: under 14px: ${report.small.join('; ')}`);
  if (report.overflowX) problems.push(`${label}: sideways scroll`);
  if (report.clipped.length) problems.push(`${label}: content wider than its box: ${report.clipped.join('; ')}`);
  return report;
}

async function shoot(width, theme) {
  const { page, context, label } = await open(width, theme);
  const report = await inspect(page, label);
  await page.screenshot({ path: `${out}/tile-${width}-${theme}.png`, fullPage: true });
  if (width === 1440 && theme === 'dark') {
    for (const id of ['a', 'b']) {
      const box = await page.locator(`#flow-${id} .flow-figure`).boundingBox();
      const pad = 32;
      await page.screenshot({
        path: `${out}/flow-${id}-1440.png`,
        fullPage: true,
        clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(width, box.width + pad * 2), height: box.height + pad * 2 },
      });
    }
  }
  await context.close();
  return report;
}

// WCAG 2 contrast of the pairs the spec names, from the tokens as the browser resolves them.
async function contrast() {
  const { page, context } = await open(1440, 'dark');
  const rows = await page.evaluate(() => {
    const pairs = [
      ['control-line', 'bg', 3],
      ['control-line', 'panel', 3],
      ['signal', 'bg', 3],
      ['signal', 'panel', 3],
      ['soft', 'panel', 4.5],
      ['text', 'panel', 4.5],
      ['muted', 'panel', 4.5],
      ['central-ink', 'central-bg', 4.5],
      ['central-line', 'bg', 3],
    ];
    const lum = (hex) => {
      const c = (i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * c(1) + 0.7152 * c(3) + 0.0722 * c(5);
    };
    const ratio = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const read = (theme) => {
      document.documentElement.setAttribute('data-theme', theme);
      const style = getComputedStyle(document.documentElement);
      return (name) => style.getPropertyValue('--' + name).trim();
    };
    const dark = read('dark');
    const d = pairs.map(([fg, bg]) => [dark(fg), dark(bg)]);
    const light = read('light');
    const l = pairs.map(([fg, bg]) => [light(fg), light(bg)]);
    return pairs.map(([fg, bg, floor], i) => ({ fg, bg, floor, dark: ratio(...d[i]).toFixed(2), light: ratio(...l[i]).toFixed(2) }));
  });
  await context.close();
  return rows;
}

const widths = extra ? [1440, 1024, 768, 390] : [1440, 390];
const reports = {};
for (const width of widths) for (const theme of ['dark', 'light']) reports[`${width} ${theme}`] = await shoot(width, theme);
const table = await contrast();
await browser.close();

for (const [label, r] of Object.entries(reports)) {
  console.log(`${label}: h1 ${r.h1}, fonts ${r.fonts}, display lines ${r.displayLines}, opening quote ${r.markEm}em, sideways ${r.overflowX}`);
}
console.log('\nText set in --muted (1440 dark):');
for (const text of reports['1440 dark'].inMuted) console.log('  ' + text);
console.log('\n| Foreground | Background | Dark | Light | Floor |');
console.log('|---|---|---|---|---|');
for (const r of table) {
  const flag = (v) => (Number(v) < r.floor ? ` FAIL` : '');
  console.log(`| --${r.fg} | --${r.bg} | ${r.dark}${flag(r.dark)} | ${r.light}${flag(r.light)} | ${r.floor} |`);
}
console.log(problems.length ? '\nProblems:\n  ' + problems.join('\n  ') : '\nProblems: none');
