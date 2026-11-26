// Writing a file by replacing it: the text goes to `<path>.tmp`, which is then renamed over
// the target, so a reader never sees half a file. On Windows that rename (and, less often,
// the temporary write) fails for a moment with EPERM, EACCES or EBUSY while another process
// (an antivirus scanner, an editor's file watcher) holds the file open. Measured 2026-11-26:
// a recording run died on such a rename after about 90 answers. Those three codes are retried
// after a short, growing wait; any other error, and the last failure, is rethrown as it came.
//
// The file-system calls and the sleep are passed in, so this is tested without Node and
// without a real locked file. scripts/record.ts wires in node:fs and sleepSync.

/** The error codes Windows gives for a file another process holds open for a moment. */
export const TRANSIENT_CODES: readonly string[] = ['EPERM', 'EACCES', 'EBUSY'];

/** The wait before each retry, in milliseconds: seven attempts over about three seconds. */
export const RETRY_DELAYS_MS: readonly number[] = [50, 100, 200, 400, 800, 1600];

export function isTransient(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && TRANSIENT_CODES.includes(code);
}

/**
 * Runs `step`, and again after each delay while it fails with a transient code. The sleep is
 * synchronous because the journal is saved from a synchronous callback.
 */
export function retryTransient<T>(step: () => T, sleep: (ms: number) => void, delaysMs: readonly number[] = RETRY_DELAYS_MS): T {
  for (let attempt = 0; ; attempt++) {
    try {
      return step();
    } catch (error) {
      const delay = delaysMs[attempt];
      if (delay === undefined || !isTransient(error)) throw error;
      sleep(delay);
    }
  }
}

/** Blocks the thread for `ms` milliseconds. Works in Node's main thread and in workers. */
export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export interface AtomicWriteFs {
  /** Writes the whole text to `path`, creating or truncating it. The folder exists. */
  writeFile: (path: string, text: string) => void;
  /** Renames `from` over `to`, replacing it. */
  rename: (from: string, to: string) => void;
  sleep: (ms: number) => void;
}

/** Writes `text` to `<path>.tmp` and renames it over `path`, each step retried while Windows holds a file. */
export function writeAtomically(path: string, text: string, fs: AtomicWriteFs): void {
  const temporary = `${path}.tmp`;
  retryTransient(() => fs.writeFile(temporary, text), fs.sleep);
  retryTransient(() => fs.rename(temporary, path), fs.sleep);
}
