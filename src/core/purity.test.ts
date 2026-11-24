/// <reference types="vite/client" />
// The core must run unchanged in the browser (ADR 0002). This reads the core's own source
// through Vite's glob import, so the check itself needs nothing from Node either.

import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['./**/*.ts', '!./**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const IMPORT_PATTERNS = [
  /(?:import|export)[^'";]*?from[ ]*['"]([^'"]+)['"]/g,
  /import[ ]*['"]([^'"]+)['"]/g,
  /import[ ]*[(][ ]*['"]([^'"]+)['"][ ]*[)]/g,
  /require[ ]*[(][ ]*['"]([^'"]+)['"][ ]*[)]/g,
];

function importedModules(source: string): string[] {
  return IMPORT_PATTERNS.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1] ?? ''));
}

/** Runtime features that tie the core to Node or to the host's clock and locale. */
const FORBIDDEN_USES = [/[^.a-zA-Z_]process[.[]/, /[^.a-zA-Z_]require[ ]*[(]/, /Buffer[.(]/, /__dirname/, /Intl[.]/, /toLocale/, /Date[.]now/, /new Date[ ]*[(]/];

function forbiddenUses(source: string): string[] {
  return FORBIDDEN_USES.filter((pattern) => pattern.test(source)).map(String);
}

describe('the core is pure TypeScript', () => {
  it('finds the core sources to check', () => {
    const files = Object.keys(sources);
    expect(files).toEqual(expect.arrayContaining(['./index.ts', './engine.ts', './ledger.ts', './format.ts']));
    expect(files.some((file) => file.endsWith('.test.ts'))).toBe(false);
  });

  it('the detectors catch what they are meant to catch', () => {
    const bad = [
      "import { readFileSync } from 'node:fs';",
      "import * as path from 'path'",
      "export { x } from 'fs';",
      "import 'node:process';",
      "const m = await import('node:fs');",
    ].join(String.fromCharCode(10));
    expect(importedModules(bad)).toEqual(['node:fs', 'path', 'fs', 'node:process', 'node:fs']);
    expect(forbiddenUses(' process.env.KEY')).not.toEqual([]);
    expect(forbiddenUses(' new Intl.NumberFormat()')).not.toEqual([]);
    expect(forbiddenUses(' new Date()')).not.toEqual([]);
  });

  it.each(Object.entries(sources))('%s imports only from inside the core and uses no Node, clock or locale API', (_file, source) => {
    for (const module of importedModules(source)) {
      expect(module, `import of "${module}"`).toMatch(/^[.][/]/);
    }
    expect(forbiddenUses(source)).toEqual([]);
  });
});
