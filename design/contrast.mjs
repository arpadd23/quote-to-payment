// Measures WCAG 2 contrast for every text and background pair the page uses, in both themes,
// reading the colours straight from src/ui/styles/tokens.css. Run: node design/contrast.mjs
// Prints a Markdown table; exits 1 if a pair is below its floor.

import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/ui/styles/tokens.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`No ${selector} in tokens.css`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const tokens = {};
  for (const match of body.matchAll(/--([a-z-]+):[ ]*(#[0-9a-fA-F]{6})/g)) tokens[match[1]] = match[2];
  return tokens;
}

const themes = { dark: block(":root[data-theme='dark']"), light: block(":root[data-theme='light']") };

function luminance(hex) {
  const channel = (i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['bg', 'panel', 'sunken', 'code-bg'];
// [foreground, backgrounds, floor, what it is]
const PAIRS = [
  ['text', SURFACES, 4.5, 'body text, headings, message text'],
  ['soft', SURFACES, 4.5, 'secondary text'],
  ['muted', SURFACES, 4.5, 'captions, notes, dates beside headings'],
  ['accent', SURFACES, 4.5, 'links, disclosure summaries'],
  ['mint-solid-hover', ['bg', 'panel'], 4.5, 'link hover'],
  ['btn-ink', ['accent', 'mint-solid-hover', 'accent-pressed'], 4.5, 'primary button text, rest, hover, pressed'],
  ['signal', ['bg', 'sunken', 'code-bg'], 4.5, 'field error text'],
  ['amber', ['bg', 'panel'], 4.5, 'overdue Amount on the money path'],
  ['central-ink', ['bg', 'panel', 'central-bg'], 4.5, 'paid Amount'],
  ['accent', ['bg', 'panel', 'code-bg'], 3, 'focus ring (non-text, 1.4.11)'],
  ['control-line', ['bg', 'panel', 'code-bg'], 3, 'edge of buttons, inputs, switches (non-text, 1.4.11)'],
  ['muted', ['bg', 'panel'], 3, 'status dot, ask (non-text)'],
  ['amber', ['bg', 'panel'], 3, 'status dot, overdue (non-text)'],
  ['signal', ['bg', 'sunken'], 3, 'status dot, needs a human (non-text)'],
  ['central-ink', ['panel'], 3, 'status dot, paid (non-text)'],
];

let failed = 0;
const lowest = { dark: Infinity, light: Infinity };
console.log('| Foreground | Background | Dark | Light | Floor | Use |');
console.log('|---|---|---|---|---|---|');
for (const [fg, backgrounds, floor, use] of PAIRS) {
  for (const bg of backgrounds) {
    const cells = ['dark', 'light'].map((theme) => {
      const t = themes[theme];
      if (!t[fg] || !t[bg]) throw new Error(`Missing --${fg} or --${bg} in ${theme}`);
      const value = ratio(t[fg], t[bg]);
      if (floor === 4.5) lowest[theme] = Math.min(lowest[theme], value);
      if (value < floor) failed++;
      return `${value.toFixed(2)}${value < floor ? ' FAIL' : ''}`;
    });
    console.log(`| --${fg} | --${bg} | ${cells[0]} | ${cells[1]} | ${floor} | ${use} |`);
  }
}
console.log('');
console.log(`Lowest text ratio: dark ${lowest.dark.toFixed(2)}, light ${lowest.light.toFixed(2)}. Failures: ${failed}.`);
process.exitCode = failed > 0 ? 1 : 0;
