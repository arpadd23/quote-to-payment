// The measured quality gate: Lighthouse, mobile and desktop, on the built pages served under a
// sub-path. Run with `npm run quality` (builds first). Lighthouse comes through npx and is not
// a dependency; it drives the Chromium that Playwright installed.
//
//   node design/quality.mjs [label] [--gzip] [--runs=N]
//
// Each page and form factor is run N times (default 3); the run with the median performance
// score is kept as design/quality/lighthouse-<page>-<form factor>[-<label>].report.{json,html}
// and the others are deleted. `--gzip` serves text files compressed, as a production host
// would. Prints a summary table (the median run's values, each run's in brackets in the order
// they ran); exits 1 if mobile performance is under 90, LCP is 2.5 s or more, or CLS is 0.1 or
// more on any page.

import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { root, serve } from './serve.mjs';

const label = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? '';
const compress = process.argv.includes('--gzip');
const runs = Number(/--runs=([0-9]+)/.exec(process.argv.join(' '))?.[1] ?? 3);
const out = join(root, 'design', 'quality');
await mkdir(out, { recursive: true });

const { server, base } = await serve({ compress });
const chromePath = chromium.executablePath();

function lighthouse(url, formFactor, outputPath) {
  const args = [
    '-y',
    'lighthouse@13.6.0',
    url,
    `--chrome-path=${chromePath}`,
    '--chrome-flags=--headless=new --no-first-run',
    '--output=json',
    '--output=html',
    `--output-path=${outputPath}`,
    '--only-categories=performance,accessibility,best-practices,seo',
    '--quiet',
    ...(formFactor === 'desktop' ? ['--preset=desktop'] : []),
  ];
  return new Promise((resolve, reject) => {
    // shell: npx is a .cmd on Windows. Every argument above is ours, none comes from outside.
    const command = ['npx', ...args.map((arg) => (arg.includes(' ') ? `"${arg}"` : arg))].join(' ');
    const child = spawn(command, { shell: true, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`lighthouse exited with ${code} for ${url} ${formFactor}`))));
  });
}

const rows = [];
let failed = false;
try {
  for (const page of ['index.html', 'en.html']) {
    for (const formFactor of ['mobile', 'desktop']) {
      const name = `lighthouse-${page.replace('.html', '')}-${formFactor}${label ? `-${label}` : ''}`;
      const path = join(out, name).split(String.fromCharCode(92)).join('/');
      const measured = [];
      for (let run = 1; run <= runs; run++) {
        const runPath = `${path}-run${run}`;
        await lighthouse(base + page, formFactor, runPath);
        const report = JSON.parse(await readFile(`${runPath}.report.json`, 'utf8'));
        measured.push({
          runPath,
          report,
          performance: report.categories.performance.score,
          lcpMs: Math.round(report.audits['largest-contentful-paint']?.numericValue ?? Number.NaN),
          tbtMs: Math.round(report.audits['total-blocking-time']?.numericValue ?? Number.NaN),
        });
      }
      // The runs in the order they ran, for the table; then sorted to find the median.
      const inOrder = [...measured];
      measured.sort((a, b) => a.performance - b.performance);
      const median = measured[Math.floor(measured.length / 2)];
      for (const { runPath } of measured) {
        for (const extension of ['json', 'html']) {
          if (runPath === median.runPath) await rename(`${runPath}.report.${extension}`, `${path}.report.${extension}`);
          else await rm(`${runPath}.report.${extension}`);
        }
      }
      const { report } = median;
      const score = (id) => Math.round((report.categories[id]?.score ?? 0) * 100);
      const audit = (id) => report.audits[id]?.numericValue ?? Number.NaN;
      const row = {
        page,
        formFactor,
        performance: score('performance'),
        performanceRuns: inOrder.map((m) => Math.round(m.performance * 100)),
        accessibility: score('accessibility'),
        bestPractices: score('best-practices'),
        seo: score('seo'),
        lcpMs: Math.round(audit('largest-contentful-paint')),
        lcpRuns: inOrder.map((m) => m.lcpMs),
        cls: Number(audit('cumulative-layout-shift').toFixed(3)),
        tbtMs: Math.round(audit('total-blocking-time')),
        tbtRuns: inOrder.map((m) => m.tbtMs),
        transferKiB: Math.round(audit('total-byte-weight') / 1024),
        report: `design/quality/${name}.report.html`,
      };
      row.belowNinety = Object.values(report.audits)
        .filter((a) => a.score !== null && a.score < 0.9 && !['informative', 'manual', 'notApplicable'].includes(a.scoreDisplayMode))
        .map((a) => `${a.id} (${a.score})`);
      rows.push(row);
      if ((formFactor === 'mobile' && row.performance < 90) || row.lcpMs >= 2500 || row.cls >= 0.1) failed = true;
    }
  }
} finally {
  server.close();
}

console.log(`${runs} runs each, ${compress ? 'gzip' : 'no compression'}; the median run by performance score is kept.`);
console.log('');
const seconds = (ms) => (ms / 1000).toFixed(2);
console.log('| Page | Form factor | Performance (runs) | Accessibility | Best practices | SEO | LCP (runs) | CLS | TBT (runs) | Transfer |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(
    `| ${r.page} | ${r.formFactor} | ${r.performance} (${r.performanceRuns.join(', ')}) | ${r.accessibility} | ${r.bestPractices} | ${r.seo} | ${seconds(r.lcpMs)} s (${r.lcpRuns.map(seconds).join(', ')}) | ${r.cls} | ${r.tbtMs} ms (${r.tbtRuns.join(', ')}) | ${r.transferKiB} KiB |`,
  );
}
console.log('');
for (const r of rows) console.log(`${r.page} ${r.formFactor}: below 0.9: ${r.belowNinety.length ? r.belowNinety.join(', ') : 'none'}; report ${r.report}`);
console.log(failed ? 'QUALITY FAILED: a target is missed (mobile performance 90, LCP under 2.5 s, CLS under 0.1).' : 'QUALITY PASSED: mobile performance at least 90, LCP under 2.5 s, CLS under 0.1 on every page.');
process.exitCode = failed ? 1 : 0;
