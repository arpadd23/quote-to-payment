/// <reference types="vite/client" />
// The page adds no Amounts (docs/core-interface.md: "no screen adds Amounts itself"). Every
// total it shows is the core's: the View's money path, a Briefing, or engine.totals. This scan
// reads every source file of src/ui, takes out comments and strings, and finds each place
// where two values are added, subtracted or multiplied. None may touch an Amount, and every
// other one must be on the reviewed list below, so new arithmetic cannot slip in unseen.

import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['./**/*.ts', './**/*.tsx', '!./**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const BACKSLASH = String.fromCharCode(92);
const LF = String.fromCharCode(10);

/**
 * The code of a source file with comments blanked, every string, template text and regular
 * expression literal replaced by the word STR, and line breaks kept, so line numbers hold.
 */
export function codeOnly(source: string): string {
  let out = '';
  let i = 0;
  let lastSignificant = '';
  const templateDepth: number[] = [];
  let braceDepth = 0;
  const skipQuoted = (quote: string) => {
    i++;
    while (i < source.length && source[i] !== quote && source[i] !== LF) {
      if (source[i] === BACKSLASH) i++;
      i++;
    }
    i++;
    out += 'STR';
    lastSignificant = 'R';
  };
  const skipTemplateText = () => {
    // From just after a backtick or a closing brace of an expression, to the next backtick or ${.
    while (i < source.length) {
      const c = source[i];
      if (c === BACKSLASH) {
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        out += 'STR';
        lastSignificant = 'R';
        return;
      }
      if (c === '$' && source[i + 1] === '{') {
        i += 2;
        out += 'STR+(';
        templateDepth.push(braceDepth);
        braceDepth++;
        lastSignificant = '(';
        return;
      }
      if (c === LF) out += LF;
      i++;
    }
  };
  while (i < source.length) {
    const c = source[i]!;
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== LF) i++;
      continue;
    }
    if (c === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === LF) out += LF;
        i++;
      }
      i += 2;
      continue;
    }
    if (c === "'" || c === '"') {
      skipQuoted(c);
      continue;
    }
    if (c === '`') {
      i++;
      skipTemplateText();
      continue;
    }
    if (c === '/' && (lastSignificant === '' || '(,=:[!&|?{};'.includes(lastSignificant))) {
      // A regular expression literal.
      i++;
      let inClass = false;
      while (i < source.length && source[i] !== LF) {
        const r = source[i];
        if (r === BACKSLASH) i++;
        else if (r === '[') inClass = true;
        else if (r === ']') inClass = false;
        else if (r === '/' && !inClass) break;
        i++;
      }
      i++;
      while (i < source.length && /[a-z]/.test(source[i]!)) i++;
      out += 'STR';
      lastSignificant = 'R';
      continue;
    }
    if (c === '{') braceDepth++;
    if (c === '}') {
      braceDepth--;
      if (templateDepth.length > 0 && templateDepth[templateDepth.length - 1] === braceDepth) {
        templateDepth.pop();
        i++;
        out += ')+';
        skipTemplateText();
        continue;
      }
    }
    out += c;
    if (c !== ' ' && c !== LF && c !== String.fromCharCode(9) && c !== String.fromCharCode(13)) lastSignificant = c;
    i++;
  }
  return out;
}

export interface Arithmetic {
  file: string;
  line: number;
  expression: string;
}

// left operand, operator (not ++, --, +=, =>), right operand taken whole.
const CLOSE_BRACKET = '[' + BACKSLASH + ']]';
const BINARY = new RegExp('([A-Za-z0-9_$.?!]*[A-Za-z0-9_$)]|' + CLOSE_BRACKET + ')[ ]*([-+*])(?![-+*=>])[ ]*([A-Za-z0-9_$(][A-Za-z0-9_$.?!]*)(?![A-Za-z0-9_$.?!]|[-=])', 'g');

/** Every binary +, - or * in a file's code, string concatenation with a literal excepted. */
export function arithmeticIn(file: string, source: string): Arithmetic[] {
  const found: Arithmetic[] = [];
  codeOnly(source)
    .split(LF)
    .forEach((text, index) => {
      for (const match of text.matchAll(BINARY)) {
        const [, left = '', operator = '', right = ''] = match;
        // Gluing text to a literal is not arithmetic; neither is the ++ and -- of a counter.
        if (operator === '+' && (left.endsWith('STR') || right.startsWith('STR') || right === '(')) continue;
        // An attribute name in JSX, such as aria-label= or data-proposal=, is one word.
        if (operator === '-' && text[(match.index ?? 0) + match[0].length] === '=') continue;
        found.push({ file, line: index + 1, expression: `${left} ${operator} ${right}` });
      }
    });
  return found;
}

/** Anything about money. None of these may ever be an operand on the page. */
const MONEY = /amount|gross|net[A-Z]|^net$|vat|paid|outstanding|excess|total|sum|owed|price|forint/i;

/**
 * The page's own arithmetic, reviewed: day differences, positions in a list or a string, and
 * the digit grouping that prints an Amount the core already computed. One line each.
 */
const REVIEWED: readonly string[] = [
  // Focus: the last card when the one decided was the last.
  './App.tsx: cards.length - 1',
  // Text: the blank line between a message and its signature, and that ending's length.
  './adapter.ts: LF + LF',
  // Days, not an Amount: how long past its due day an Invoice is today.
  './adapter.ts: view.day - invoice.dueOn',
  // The Rules' day list is 0-based, a Category's step 1-based.
  './adapter.ts: step) - 1',
  './adapter.ts: SIGNATURE_GAP + signature',
  './adapter.ts: message.body.length - ending.length',
  // The replay runs the Ledger up to and including one Payment.
  './adapter.ts: index + 1',
  // Arrow keys moving between the phone tabs.
  './components/DemoPage.tsx: index + 1',
  './components/DemoPage.tsx: index + order.length',
  './components/DemoPage.tsx: order.length - 1',
  // How many earlier days the Ledger's toggle reveals.
  './components/LedgerPanel.tsx: allDays.length - RECENT_DAYS',
  // Positions in the editor's text and its slot tokens.
  './components/MessageBox.tsx: segments.length - 1',
  './components/MessageBox.tsx: segments.length - 1',
  './components/MessageBox.tsx: offset - 1',
  // Pixels: whether the money strip scrolls.
  './components/MoneyPath.tsx: element.clientWidth + 1',
  // Sort order of Proposals and of Ledger days and Entries.
  './components/Proposals.tsx: a.index - b.index',
  // Pixels: how far the phone's link strip scrolls to keep the active link in it.
  './components/SiteNav.tsx: own.left - box.left',
  // Printing: digit grouping of an Amount the core computed; a calendar date from a Demo day;
  // the cost of the recorded run in US cents (dollars, not an Amount).
  './format.ts: digits.length - i',
  './format.ts: ) - 1',
  './format.ts: ) + day',
  './format.ts: cost * 100',
  // Pixels on screen: the reading line under the bar, the end of the page, the last section.
  './landing.ts: navBottom + viewportHeight',
  './landing.ts: scrollY + viewportHeight',
  './landing.ts: scrollHeight - 2',
  './landing.ts: boxes.length - 1',
  './ledger-view.ts: b - a',
  './ledger-view.ts: a.seq - b.seq',
  // Positions while splitting a template into text and slots.
  './message-template.ts: match.index + match',
  './rich.ts: match.index + match',
  './rich.ts: parts.length - 1',
  './rich.ts: match.index + match',
  './rich.ts: merged.length - 1',
  './rich.ts: merged.length - 1',
  // Text: two neighbouring strings merged into one.
  './rich.ts: previous + part',
  // The restart counter.
  './session.ts: state.run + 1',
  // The showcase's own sample numbering.
  './showcase.tsx: n + 1',
];

describe('the page adds no Amounts', () => {
  const all = Object.entries(sources).flatMap(([file, source]) => arithmeticIn(file, source));

  it('scans every source file of the page', () => {
    expect(Object.keys(sources)).toEqual(expect.arrayContaining(['./adapter.ts', './session.ts', './components/Closing.tsx', './format.ts']));
  });

  it('finds arithmetic where it is written, and not inside strings, comments or regular expressions', () => {
    const sample = [
      "const a = 'x - y' + b; // c - d",
      'const owed = invoice.grossAmount - paid;',
      'const s = `${n}-${m}`;',
      'const r = /a-z+b/g.test(t) ? i + 1 : 0;',
      '<li aria-label={x} data-proposal={y}>',
      'for (let i = 0; i < n; i++) total += x;',
    ].join(LF);
    expect(arithmeticIn('sample.ts', sample).map((a) => a.expression)).toEqual(['invoice.grossAmount - paid', 'i + 1']);
  });

  it('touches no Amount anywhere', () => {
    const money = all.filter((a) => a.expression.split(/ [-+*] /).some((operand) => MONEY.test(operand)));
    expect(money).toEqual([]);
  });

  it('has no sum written as a fold or a compound assignment over money', () => {
    const folds = Object.entries(sources).flatMap(([file, source]) =>
      codeOnly(source)
        .split(LF)
        .flatMap((text, index) => (/reduce[(]|[+*-]=/.test(text) && MONEY.test(text) ? [`${file}:${index + 1}: ${text.trim()}`] : [])),
    );
    expect(folds).toEqual([]);
  });

  it('does only the reviewed arithmetic, so a new sum cannot slip in unseen', () => {
    expect(all.map((a) => `${a.file}: ${a.expression}`)).toEqual(REVIEWED);
  });
});
