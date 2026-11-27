import { describe, expect, it } from 'vitest';
import { checkReadmes } from './readme-counts';
import type { FileRead } from './readme-counts';

const NL = String.fromCharCode(10);

/** A Vitest JSON report in the shape Vitest 4 writes: the total in numTotalTests, one testResults entry per test file. */
function vitestReport(tests: number, files: number, path = 'node_modules/.cache/check-readme/vitest.json'): FileRead {
  const testResults = Array.from({ length: files }, (_, index) => ({ name: `C:/repo/src/file-${index}.test.ts`, status: 'passed', assertionResults: [] }));
  return { path, text: JSON.stringify({ numTotalTests: tests, numPassedTests: tests, numFailedTests: 0, success: true, testResults }) };
}

/** README.md with its "Measured results" table, the Automated tests row holding `value`. */
function englishReadme(value: string, path = 'README.md'): FileRead {
  const lines = [
    '## Measured results',
    '',
    '| What | Value | How |',
    '|---|---|---|',
    `| Automated tests | ${value} | ` + '`npm test`, from PowerShell, 2026-11-27 |',
    '| Never-events with their own tests | 7 of 7 | the table above |',
  ];
  return { path, text: lines.join(NL) };
}

/** README.hu.md with its "Mért eredmények" table, the Automatikus tesztek row holding `value`. */
function hungarianReadme(value: string, path = 'README.hu.md'): FileRead {
  const lines = [
    '## Mért eredmények',
    '',
    '| Mi | Érték | A mérés módja |',
    '|---|---|---|',
    `| Automatikus tesztek | ${value} | ` + '`npm test`, PowerShellből, 2026-11-27 |',
    '| Tiltott események saját tesztekkel | 7-ből 7 | a fenti táblázat |',
  ];
  return { path, text: lines.join(NL) };
}

describe('the README check', () => {
  it('passes when both READMEs state the test count and file count Vitest measured', () => {
    const verdict = checkReadmes(vitestReport(1281, 53), [
      englishReadme('1281 in 53 files, all passing'),
      hungarianReadme('1281 teszt 53 fájlban, mind sikeres'),
    ]);
    expect(verdict).toEqual({
      passed: true,
      line: 'README CHECK PASSED: README.md and README.hu.md say 1281 tests in 53 files, as Vitest measured.',
    });
  });

  it('can check a single README', () => {
    expect(checkReadmes(vitestReport(1281, 53), [hungarianReadme('1281 teszt 53 fájlban, mind sikeres')])).toEqual({
      passed: true,
      line: 'README CHECK PASSED: README.hu.md says 1281 tests in 53 files, as Vitest measured.',
    });
  });

  it('fails and names the README whose counts differ from what Vitest measured', () => {
    const verdict = checkReadmes(vitestReport(1281, 53), [
      englishReadme('1275 in 52 files, all passing'),
      hungarianReadme('1281 teszt 53 fájlban, mind sikeres'),
    ]);
    expect(verdict).toEqual({
      passed: false,
      line: 'README CHECK FAILED: README.md says 1275 tests in 52 files; Vitest measured 1281 in 53.',
    });
  });

  it('gives one clause per wrong README, in the order given, and a file count alone can be wrong', () => {
    const verdict = checkReadmes(vitestReport(1281, 53), [
      englishReadme('1275 in 52 files, all passing'),
      hungarianReadme('1281 teszt 52 fájlban, mind sikeres'),
    ]);
    expect(verdict).toEqual({
      passed: false,
      line: 'README CHECK FAILED: README.md says 1275 tests in 52 files; README.hu.md says 1281 tests in 52 files; Vitest measured 1281 in 53.',
    });
  });

  it('fails when a README has no Automated tests row in either language', () => {
    const noRow: FileRead = { path: 'README.md', text: ['# B', '', '| What | Value | How |', '|---|---|---|', '| Never-events | 7 of 7 | the table |'].join(NL) };
    const verdict = checkReadmes(vitestReport(1281, 53), [noRow, hungarianReadme('1281 teszt 53 fájlban, mind sikeres')]);
    expect(verdict).toEqual({
      passed: false,
      line: 'README CHECK FAILED: README.md has no "Automated tests" or "Automatikus tesztek" row.',
    });
  });

  it('fails when the row is there but does not read as counts, quoting it against the shape its language expects', () => {
    const verdict = checkReadmes(vitestReport(1281, 53), [
      englishReadme('about 1300, all passing'),
      hungarianReadme('sok teszt, mind sikeres'),
    ]);
    expect(verdict).toEqual({
      passed: false,
      line:
        'README CHECK FAILED: README.md: the "Automated tests" row reads "about 1300, all passing", not "<tests> in <files> files"; ' +
        'README.hu.md: the "Automatikus tesztek" row reads "sok teszt, mind sikeres", not "<tests> teszt <files> fájlban".',
    });
  });

  it('fails when a README could not be read, giving the reason', () => {
    const verdict = checkReadmes(vitestReport(1281, 53), [englishReadme('1281 in 53 files, all passing'), { path: 'README.hu.md', unreadable: 'ENOENT' }]);
    expect(verdict).toEqual({ passed: false, line: 'README CHECK FAILED: cannot read README.hu.md (ENOENT).' });
  });
});

describe('the README check, when the Vitest report cannot be used', () => {
  const readmes: [FileRead, FileRead] = [englishReadme('1281 in 53 files, all passing'), hungarianReadme('1281 teszt 53 fájlban, mind sikeres')];
  const path = 'node_modules/.cache/check-readme/vitest.json';

  it('fails when the report could not be read, giving the reason', () => {
    expect(checkReadmes({ path, unreadable: 'ENOENT' }, readmes)).toEqual({
      passed: false,
      line: 'README CHECK FAILED: cannot read the Vitest report node_modules/.cache/check-readme/vitest.json (ENOENT).',
    });
  });

  it('fails when the report is not JSON (a run cut short)', () => {
    expect(checkReadmes({ path, text: '{"numTotalTests": 12' }, readmes)).toEqual({
      passed: false,
      line: 'README CHECK FAILED: the Vitest report node_modules/.cache/check-readme/vitest.json is not valid JSON.',
    });
  });

  it.each(['{}', 'null', '[]', '{"numTotalTests":"1281","testResults":[]}', '{"numTotalTests":1281,"testResults":{}}', '{"numTotalTests":-1,"testResults":[]}'])(
    'fails when the JSON is not a Vitest report: %s',
    (text) => {
      expect(checkReadmes({ path, text }, readmes)).toEqual({
        passed: false,
        line: 'README CHECK FAILED: the Vitest report node_modules/.cache/check-readme/vitest.json has no numTotalTests count and testResults list.',
      });
    },
  );
});
