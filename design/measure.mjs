// First-load measurements in Playwright's Chromium, on the built pages served under a
// sub-path, with a slow phone network and a slowed CPU: layout shift (summed from the
// PerformanceObserver, as CLS counts it), first contentful paint, largest contentful paint,
// the bytes transferred, and every web font with when it finished. A check beside Lighthouse
// (design/quality.mjs) that reads the browser's own numbers.
// Run: node design/measure.mjs [runs] [--gzip]

import { chromium } from 'playwright';
import { serve } from './serve.mjs';

// node design/measure.mjs [runs] [--gzip]
const runs = Number(process.argv.find((arg) => /^[0-9]+$/.test(arg)) ?? 3);
const compress = process.argv.includes('--gzip');
const { server, base } = await serve({ compress });
console.log(`${runs} runs each, ${compress ? 'gzip' : 'no compression'}; the median by LCP is shown.`);
const browser = await chromium.launch();

async function measure(file, { width, height, mobile }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await context.addInitScript(() => {
    window.__shifts = [];
    window.__lcp = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.__shifts.push({ value: entry.value, at: Math.round(entry.startTime), nodes: entry.sources.map((s) => s.node?.className || s.node?.nodeName || '?') });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__lcp = Math.round(entry.startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (mobile) {
    // Lighthouse's "slow 4G": 150 ms round trip, 1.6 Mbit/s down, CPU four times slower.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  let bytes = 0;
  cdp.on('Network.loadingFinished', (event) => {
    bytes += event.encodedDataLength;
  });
  await page.goto(base + file, { waitUntil: 'load' });
  await page.waitForSelector('.header__day-number');
  await page.waitForTimeout(2500);
  const result = await page.evaluate(() => {
    const paint = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
    const fonts = performance
      .getEntriesByType('resource')
      .filter((r) => r.name.endsWith('.woff2'))
      .map((r) => `${r.name.split('/').pop().replace('ibm-plex-', '').replace('-normal.woff2', '')}@${Math.round(r.responseEnd)}`);
    return {
      cls: window.__shifts.reduce((sum, s) => sum + s.value, 0),
      shifts: window.__shifts,
      fcp: Math.round(paint?.startTime ?? 0),
      lcp: window.__lcp,
      fonts,
    };
  });
  await context.close();
  return { ...result, bytes };
}

const forms = { mobile: { width: 390, height: 844, mobile: true }, desktop: { width: 1350, height: 940, mobile: false } };
try {
  for (const file of ['index.html', 'en.html']) {
    for (const [name, form] of Object.entries(forms)) {
      const all = [];
      for (let i = 0; i < runs; i++) all.push(await measure(file, form));
      all.sort((a, b) => a.lcp - b.lcp);
      const median = all[Math.floor(all.length / 2)];
      console.log(
        `${file} ${name}: CLS ${median.cls.toFixed(3)} (runs ${all.map((r) => r.cls.toFixed(3)).join(', ')}), FCP ${median.fcp} ms, LCP ${median.lcp} ms (runs ${all.map((r) => r.lcp).join(', ')}), transferred ${Math.round(median.bytes / 1024)} KiB`,
      );
      for (const shift of median.shifts) console.log(`  shift ${shift.value.toFixed(4)} at ${shift.at} ms: ${shift.nodes.join(', ')}`);
      console.log(`  fonts done at: ${median.fonts.join(', ')}`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
