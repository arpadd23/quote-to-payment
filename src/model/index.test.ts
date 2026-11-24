/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { CAST_LABELS_SOURCE } from '../demo/cast-labels';
import { cast } from '../demo/cast';
import { COMMITTED_RECORDINGS, demoModel } from './index';
import { PROMPT_VERSION } from './prompts';
import { emptyRecording, parseRecording } from './recorded';
import type { Recording } from './recorded';

const reply = cast.quotes[0]!.replies[0]!;
const quoteTitle = cast.quotes[0]!.title;

function recordingFor(language: 'hu' | 'en', overrides: Partial<Recording['meta']> = {}): Recording {
  const base = emptyRecording(language);
  return {
    ...base,
    meta: { ...base.meta, source: 'recorded', transport: 'api', recordedOn: '2026-12-01', models: { reading: 'claude-opus-5-5', wording: 'claude-opus-5-5' }, ...overrides },
    readings: [{ request: { replyText: reply.text, quoteTitle, language }, reading: { kind: 'unclear', asks: 'Recorded.' } }],
    wordings: [],
  };
}

describe('demoModel', () => {
  it('uses a valid recording for the language and says where it came from', async () => {
    const { model, source } = demoModel('hu', { './recorded/hu.json': recordingFor('hu') });
    expect(source.kind).toBe('recorded');
    expect(source.kind === 'recorded' && source.meta.recordedOn).toBe('2026-12-01');
    await expect(model.read({ replyText: reply.text, quoteTitle, language: 'hu' })).resolves.toEqual({ kind: 'unclear', asks: 'Recorded.' });
  });

  it('falls back to the Cast labels when there is no recording, an empty one, a stale one or a broken one', async () => {
    for (const recordings of [
      {},
      { './recorded/hu.json': emptyRecording('hu') },
      { './recorded/hu.json': recordingFor('hu', { promptVersion: '00000000000000' }) },
      { './recorded/hu.json': { format: 1, meta: 'broken' } },
      { './recorded/en.json': recordingFor('en') },
    ]) {
      const { model, source } = demoModel('hu', recordings);
      expect(source).toEqual({ kind: CAST_LABELS_SOURCE });
      await expect(model.read({ replyText: reply.text, quoteTitle, language: 'hu' })).resolves.toMatchObject({ kind: reply.kind });
    }
  });

  it('does not use a recording made for the other language', () => {
    expect(demoModel('en', { './recorded/en.json': recordingFor('hu') }).source.kind).toBe(CAST_LABELS_SOURCE);
    expect(demoModel('en', { './recorded/en.json': recordingFor('en') }).source.kind).toBe('recorded');
  });
});

describe('the committed recordings', () => {
  it('include the Hungarian file, so the import is never missing', () => {
    expect(Object.keys(COMMITTED_RECORDINGS)).toContain('./recorded/hu.json');
  });

  it.each(Object.entries(COMMITTED_RECORDINGS))('%s is a recording, current with the prompts if it is a real one', (file, value) => {
    const recording = parseRecording(value);
    expect(file).toBe(`./recorded/${recording.meta.language}.json`);
    if (recording.meta.source === 'recorded') expect(recording.meta.promptVersion, 'record again: npm run record').toBe(PROMPT_VERSION);
  });
});

// ---------------------------------------------------------------------------------------------
// The page bundle must not pull in anything Node-only (ADR 0002).

const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const IMPORT_PATTERNS = [
  /(?:import|export)[^'";]*?from[ ]*['"]([^'"]+)['"]/g,
  /import[ ]*['"]([^'"]+)['"]/g,
  /import[ ]*[(][ ]*['"]([^'"]+)['"][ ]*[)]/g,
  /require[ ]*[(][ ]*['"]([^'"]+)['"][ ]*[)]/g,
];

function importsOf(source: string): string[] {
  return IMPORT_PATTERNS.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1] ?? ''));
}

/** Joins a relative specifier onto the importing file's folder, the way the glob keys are written (relative to src/model). */
function resolve(from: string, specifier: string): string | undefined {
  const parts = from.split('/').slice(0, -1).filter((step) => step !== '.');
  for (const step of specifier.split('/')) {
    if (step === '.') continue;
    if (step === '..') {
      if (parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
      else parts.push('..');
    } else parts.push(step);
  }
  let base = parts.join('/');
  // A path that leaves src/model and comes back in is written the way the glob keys are.
  if (base.startsWith('../model/')) base = base.slice('../model'.length);
  if (!base.startsWith('.') && !base.startsWith('/')) base = `./${base}`;
  if (base.startsWith('/')) base = `.${base}`;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`];
  return candidates.find((candidate) => candidate in sources);
}

function reachableFrom(entry: string): { files: Set<string>; external: Set<string> } {
  const files = new Set<string>();
  const external = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    for (const specifier of importsOf(sources[file] ?? '')) {
      if (!specifier.startsWith('.')) {
        external.add(specifier);
        continue;
      }
      if (specifier.endsWith('.json') || specifier.endsWith('.css')) continue;
      const target = resolve(file, specifier);
      if (target === undefined) throw new Error(`${file} imports ${specifier}, which the scan cannot find`);
      queue.push(target);
    }
  }
  return { files, external };
}

describe('the page side of src/model', () => {
  it('finds the sources it scans', () => {
    expect(Object.keys(sources)).toEqual(expect.arrayContaining(['./index.ts', './cli-transport.ts', '../core/index.ts', '../demo/cast-labels.ts']));
  });

  it('the import detector catches the forms an import can take', () => {
    const sample = [
      "import { spawn } from 'node:child_process';",
      "import fs from 'fs'",
      "export { x } from './x';",
      "import 'side-effect';",
      "const m = await import('node:os');",
    ].join(String.fromCharCode(10));
    expect(importsOf(sample).sort()).toEqual(['./x', 'fs', 'node:child_process', 'node:os', 'side-effect']);
  });

  it('the scan follows imports across folders', () => {
    const { files } = reachableFrom('./index.ts');
    expect([...files]).toEqual(expect.arrayContaining(['./index.ts', './recorded.ts', './prompts.ts', '../demo/cast-labels.ts', '../core/index.ts', '../core/engine.ts']));
  });

  it('reaches no Node-only module and not the command-line transport from src/model/index.ts', () => {
    const { files, external } = reachableFrom('./index.ts');
    expect([...external]).toEqual([]);
    expect(files.has('./cli-transport.ts')).toBe(false);
    expect(files.has('./run.ts')).toBe(false);
    for (const file of files) expect(sources[file], file).not.toMatch(/[^.a-zA-Z_]process[.[]|child_process|node:/);
  });

  it('the demo page itself, from its entry, reaches React and nothing Node-only, and none of the transports or the run', () => {
    const { files, external } = reachableFrom('../ui/main.tsx');
    // The page really does reach src/model now that it takes its Model from demoModel.
    expect(files.has('./index.ts')).toBe(true);
    expect([...external].sort()).toEqual(['react', 'react-dom/client']);
    for (const file of ['./transport.ts', './live.ts', './run.ts', './cli-transport.ts']) expect(files.has(file), file).toBe(false);
    // "node:" only as a module specifier: the page's DOM code names a parameter `node: Node`.
    for (const file of files) expect(sources[file], file).not.toMatch(/[^.a-zA-Z_]process[.[]|child_process|['"]node:/);
  });
});
