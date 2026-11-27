// npx tsx scripts/check-readme.ts <vitest json report> <readme> [<readme> ...]
//
// Does the Automated tests row in each README state the test count and test-file count Vitest
// measured? `npm run check:readme` first runs Vitest with a JSON reporter writing the report to
// node_modules/.cache/check-readme/vitest.json, then this on README.md and README.hu.md. Prints
// one line, README CHECK PASSED or README CHECK FAILED with the reason; exit code 0 or 1.
// The logic is in scripts/readme-counts.ts; this file only reads the files and prints.

import { readFileSync } from 'node:fs';
import { checkReadmes } from './readme-counts';
import type { FileRead } from './readme-counts';

function read(path: string): FileRead {
  try {
    return { path, text: readFileSync(path, 'utf8') };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { path, unreadable: code ?? (error instanceof Error ? error.message : String(error)) };
  }
}

const [reportPath, firstReadme, ...moreReadmes] = process.argv.slice(2);
if (reportPath === undefined || firstReadme === undefined) {
  console.log('README CHECK FAILED: usage: tsx scripts/check-readme.ts <vitest json report> <readme> [<readme> ...].');
  process.exitCode = 1;
} else {
  const verdict = checkReadmes(read(reportPath), [read(firstReadme), ...moreReadmes.map((path) => read(path))]);
  console.log(verdict.line);
  process.exitCode = verdict.passed ? 0 : 1;
}
