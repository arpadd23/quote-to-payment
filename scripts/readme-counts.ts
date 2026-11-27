// The logic behind `npm run check:readme`: does the Automated tests row in each README state the
// test count and test-file count Vitest measured? Pure: scripts/check-readme.ts reads the files
// and prints the line.

/** A file as the command line read it: its text, or why it could not be read (an error code such as ENOENT). */
export type FileRead = { readonly path: string; readonly text: string } | { readonly path: string; readonly unreadable: string };

/** The one line the check prints, and whether it passed. */
export type Verdict = { readonly passed: boolean; readonly line: string };

type Counts = { readonly tests: number; readonly files: number };

/** The two labels the row goes by; the label tells the README's language. */
const ROWS = [
  { label: 'Automated tests', value: /^([0-9]+) in ([0-9]+) files/, shape: '<tests> in <files> files' },
  { label: 'Automatikus tesztek', value: /^([0-9]+) teszt ([0-9]+) fájlban/, shape: '<tests> teszt <files> fájlban' },
] as const;

/**
 * What the Vitest report measured, or why it cannot be read from it. Vitest 4's JSON report holds
 * the test total in numTotalTests and one testResults entry per test file.
 */
function measuredCounts(report: FileRead): Counts | string {
  if ('unreadable' in report) return `cannot read the Vitest report ${report.path} (${report.unreadable})`;
  let json: unknown;
  try {
    json = JSON.parse(report.text);
  } catch {
    return `the Vitest report ${report.path} is not valid JSON`;
  }
  const fields: Record<string, unknown> = typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : {};
  const tests = fields['numTotalTests'];
  const files = fields['testResults'];
  if (typeof tests !== 'number' || !Number.isInteger(tests) || tests < 0 || !Array.isArray(files)) {
    return `the Vitest report ${report.path} has no numTotalTests count and testResults list`;
  }
  return { tests, files: files.length };
}

/** The counts the README's Automated tests row states, or why they cannot be read from it. */
function statedCounts(readme: FileRead): Counts | string {
  if ('unreadable' in readme) return `cannot read ${readme.path} (${readme.unreadable})`;
  for (const line of readme.text.split(String.fromCharCode(10))) {
    const cells = line.split('|').map((cell) => cell.trim());
    const row = ROWS.find((candidate) => cells[0] === '' && cells[1] === candidate.label);
    if (row === undefined) continue;
    const value = cells[2] ?? '';
    const match = row.value.exec(value);
    if (match === null) return `${readme.path}: the "${row.label}" row reads "${value}", not "${row.shape}"`;
    return { tests: Number(match[1]), files: Number(match[2]) };
  }
  return `${readme.path} has no "Automated tests" or "Automatikus tesztek" row`;
}

/** "A says", "A and B say", "A, B and C say". */
function subject(paths: readonly string[]): string {
  if (paths.length === 1) return `${paths[0]} says`;
  return `${paths.slice(0, -1).join(', ')} and ${paths[paths.length - 1]} say`;
}

const failed = (problems: readonly string[]): Verdict => ({ passed: false, line: `README CHECK FAILED: ${problems.join('; ')}.` });

/** Compares the Automated tests row of every README with what the Vitest report measured. */
export function checkReadmes(report: FileRead, readmes: readonly [FileRead, ...FileRead[]]): Verdict {
  const measured = measuredCounts(report);
  if (typeof measured === 'string') return failed([measured]);
  const problems: string[] = [];
  let mismatched = false;
  for (const readme of readmes) {
    const stated = statedCounts(readme);
    if (typeof stated === 'string') {
      problems.push(stated);
    } else if (stated.tests !== measured.tests || stated.files !== measured.files) {
      problems.push(`${readme.path} says ${stated.tests} tests in ${stated.files} files`);
      mismatched = true;
    }
  }
  if (mismatched) problems.push(`Vitest measured ${measured.tests} in ${measured.files}`);
  if (problems.length > 0) return failed(problems);
  const paths = readmes.map((readme) => readme.path);
  return {
    passed: true,
    line: `README CHECK PASSED: ${subject(paths)} ${measured.tests} tests in ${measured.files} files, as Vitest measured.`,
  };
}
