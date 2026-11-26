// Writing a file by replacing it, with retries for the moments Windows refuses the rename.
// The file-system calls and the sleep are fakes, so no real file is locked.

import { describe, expect, it } from 'vitest';
import { RETRY_DELAYS_MS, retryTransient, sleepSync, writeAtomically } from './atomic-write';
import type { AtomicWriteFs } from './atomic-write';

/** An error as Node's fs throws it: a message and a code. */
const fsError = (code: string) => Object.assign(new Error(`${code}: operation failed, rename 'a.tmp' -> 'a'`), { code });

/** Throws these errors on the first calls, one per call, then succeeds; counts every call. */
function flaky(errors: readonly unknown[]) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    run: () => {
      const error = errors[calls++];
      if (error !== undefined) throw error;
      return 'done';
    },
  };
}

describe('retrying a file-system step that Windows refuses for a moment', () => {
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    it(`retries ${code} after a short wait and succeeds when the file is free again`, () => {
      const step = flaky([fsError(code), fsError(code)]);
      const slept: number[] = [];
      expect(retryTransient(step.run, (ms) => slept.push(ms))).toBe('done');
      expect(step.calls).toBe(3);
      expect(slept).toEqual([50, 100]);
    });
  }

  it('waits a short, growing delay, a few seconds in all', () => {
    expect(RETRY_DELAYS_MS[0]).toBeLessThanOrEqual(100);
    for (let index = 1; index < RETRY_DELAYS_MS.length; index++) expect(RETRY_DELAYS_MS[index]!).toBeGreaterThan(RETRY_DELAYS_MS[index - 1]!);
    const total = RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0);
    expect(total).toBeGreaterThanOrEqual(1000);
    expect(total).toBeLessThanOrEqual(5000);
  });

  it('gives up after the last delay and rethrows the original error of the last attempt', () => {
    const errors = Array.from({ length: 20 }, () => fsError('EPERM'));
    const step = flaky(errors);
    const slept: number[] = [];
    let thrown: unknown;
    try {
      retryTransient(step.run, (ms) => slept.push(ms));
    } catch (error) {
      thrown = error;
    }
    expect(step.calls).toBe(RETRY_DELAYS_MS.length + 1);
    expect(thrown).toBe(errors[RETRY_DELAYS_MS.length]);
    expect(slept).toEqual([...RETRY_DELAYS_MS]);
  });

  it('does not retry any other error, and rethrows it as it came', () => {
    for (const error of [fsError('ENOENT'), fsError('ENOSPC'), new Error('no code'), 'a string']) {
      const step = flaky([error]);
      const slept: number[] = [];
      let thrown: unknown;
      try {
        retryTransient(step.run, (ms) => slept.push(ms));
      } catch (caught) {
        thrown = caught;
      }
      expect(thrown).toBe(error);
      expect(step.calls).toBe(1);
      expect(slept).toEqual([]);
    }
  });

  it('sleeps synchronously for about the time asked', () => {
    const start = performance.now();
    sleepSync(40);
    const waited = performance.now() - start;
    expect(waited).toBeGreaterThanOrEqual(35);
    expect(waited).toBeLessThan(1000);
  });
});

describe('writing a file atomically', () => {
  function fakeFs(fail: { writeFile?: unknown[]; rename?: unknown[] } = {}) {
    const steps: string[] = [];
    const slept: number[] = [];
    const writes = flaky(fail.writeFile ?? []);
    const renames = flaky(fail.rename ?? []);
    const fs: AtomicWriteFs = {
      writeFile: (path, text) => {
        steps.push(`write ${path} ${text}`);
        writes.run();
      },
      rename: (from, to) => {
        steps.push(`rename ${from} ${to}`);
        renames.run();
      },
      sleep: (ms) => slept.push(ms),
    };
    return { fs, steps, slept };
  }

  it('writes a temporary file beside the target, then renames it over the target', () => {
    const { fs, steps, slept } = fakeFs();
    writeAtomically('C:/temp/out/journal.hu.json', '{}', fs);
    expect(steps).toEqual(['write C:/temp/out/journal.hu.json.tmp {}', 'rename C:/temp/out/journal.hu.json.tmp C:/temp/out/journal.hu.json']);
    expect(slept).toEqual([]);
  });

  it('retries the rename while another process holds the target open', () => {
    const { fs, steps, slept } = fakeFs({ rename: [fsError('EPERM'), fsError('EBUSY'), fsError('EACCES')] });
    writeAtomically('out/a.json', 'x', fs);
    expect(steps.filter((step) => step.startsWith('rename'))).toHaveLength(4);
    expect(steps.filter((step) => step.startsWith('write'))).toHaveLength(1);
    expect(slept).toEqual([50, 100, 200]);
  });

  it('retries the temporary write the same way', () => {
    const { fs, steps } = fakeFs({ writeFile: [fsError('EBUSY')] });
    writeAtomically('out/a.json', 'x', fs);
    expect(steps).toEqual(['write out/a.json.tmp x', 'write out/a.json.tmp x', 'rename out/a.json.tmp out/a.json']);
  });

  it('does not rename when the temporary write fails for good, and rethrows its error', () => {
    const full = fsError('ENOSPC');
    const { fs, steps } = fakeFs({ writeFile: [full] });
    expect(() => writeAtomically('out/a.json', 'x', fs)).toThrow(full);
    expect(steps).toEqual(['write out/a.json.tmp x']);
  });

  it('rethrows the original rename error once the retries are used up', () => {
    const errors = Array.from({ length: 20 }, (_, index) => fsError(index % 2 === 0 ? 'EPERM' : 'EBUSY'));
    const { fs } = fakeFs({ rename: errors });
    let thrown: unknown;
    try {
      writeAtomically('out/a.json', 'x', fs);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(errors[RETRY_DELAYS_MS.length]);
  });
});
