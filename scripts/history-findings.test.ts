import { describe, expect, it } from 'vitest';
import { checkHistory } from './history-findings';

const NUL = String.fromCharCode(0);
const NL = String.fromCharCode(10);

const SHA_A = 'a'.repeat(40);
const NOREPLY = '1234567+someone' + '@' + 'users.noreply.github.com';

type Commit = {
  readonly sha?: string;
  readonly ref?: string;
  readonly author?: string;
  readonly committer?: string;
  readonly committedAt?: number;
  readonly message?: string;
  readonly patch?: string;
};

/** The committer time of the commit that moved the test addresses to a reserved domain, in unix seconds. */
const MOVE = 1795992182;

/** One commit as LOG_ARGS makes git print it: NUL-separated header fields, the message, then the patch. */
function commit({ sha = SHA_A, ref = 'refs/heads/main', author = NOREPLY, committer = NOREPLY, committedAt = MOVE - 86400, message = 'Add a file' + NL, patch = '' }: Commit): string {
  return [NUL + sha, ref, author, committer, String(committedAt), message, NL + patch].join(NUL);
}

/** The patch of a commit that adds one new file with the given lines (git's -U0 output). */
function addFile(path: string, lines: readonly string[]): string {
  return [
    `diff --git a/${path} b/${path}`,
    'new file mode 100644',
    'index 0000000..1111111',
    '--- /dev/null',
    `+++ b/${path}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((line) => '+' + line),
    '',
  ].join(NL);
}

/** An e-mail address built from its parts, so this file holds none for the check to find. */
const address = (local: string, domain: string): string => local + '@' + domain;

/** The patch of a commit that changes an existing file: lines added from `start` on. */
function changeFile(path: string, start: number, lines: readonly string[]): string {
  return [
    `diff --git a/${path} b/${path}`,
    'index 1111111..2222222 100644',
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -${start} +${start},${lines.length} @@`,
    ...lines.map((line) => '+' + line),
    '',
  ].join(NL);
}

describe('the history check', () => {
  it('passes a clean history and counts the commits and the lines it scanned', () => {
    const log =
      commit({ sha: 'a'.repeat(40), message: 'First' + NL + NL + 'The body.' + NL, patch: addFile('src/a.ts', ['export const a = 1;', 'export const b = 2;']) }) +
      commit({ sha: 'b'.repeat(40), message: 'Second' + NL, patch: addFile('src/b.ts', ['export const c = 3;']) });
    expect(checkHistory({ log, head: null })).toEqual({
      passed: true,
      output: ['HISTORY CHECK PASSED: 2 commits, 9 lines scanned'],
    });
  });

  it('fails when it scanned no commits (an empty repo)', () => {
    expect(checkHistory({ log: '', head: null })).toEqual({ passed: false, output: ['HISTORY CHECK FAILED: no commits scanned'] });
  });

  it('fails when it scanned no lines (an empty commit with an empty message)', () => {
    expect(checkHistory({ log: commit({ message: '' }), head: null })).toEqual({
      passed: false,
      output: ['HISTORY CHECK FAILED: 0 lines scanned in 1 commits'],
    });
  });

  it('fails on text that is not the log format it asked git for, rather than passing it unread', () => {
    expect(checkHistory({ log: 'commit ' + SHA_A + NL + 'Author: someone' + NL, head: null })).toEqual({
      passed: false,
      output: ['HISTORY CHECK FAILED: the git log output is not in the expected format'],
    });
  });
});

describe('the history check, on e-mail addresses', () => {
  it('finds an address in a file, the commit message, the author and the committer, naming the commit, the ref, the place and the kind', () => {
    const log = commit({
      sha: 'c'.repeat(40),
      ref: 'refs/heads/main',
      author: address('anna.kovacs', 'mail.hu'),
      committer: address('ci', 'builds.io'),
      message: 'Add the contact' + NL + NL + 'Asked by ' + address('boss', 'company.hu') + '.' + NL,
      patch: changeFile('docs/contact.md', 7, ['Write to ' + address('office', 'company.hu') + ' or call.']),
    });
    expect(checkHistory({ log, head: null })).toEqual({
      passed: false,
      output: [
        `- e-mail address: ${address('anna.kovacs', 'mail.hu')} | author | commit cccccccccccc | reached from refs/heads/main`,
        `- e-mail address: ${address('ci', 'builds.io')} | committer | commit cccccccccccc | reached from refs/heads/main`,
        `- e-mail address: ${address('boss', 'company.hu')} | commit message line 3 | commit cccccccccccc | reached from refs/heads/main`,
        `- e-mail address: ${address('office', 'company.hu')} | docs/contact.md line 7 | commit cccccccccccc | reached from refs/heads/main`,
        'HISTORY CHECK FAILED: 4 findings in 1 commits, 5 lines scanned',
      ],
    });
  });

  it('finds an address written into a template literal, with no plain local part', () => {
    const log = commit({ patch: addFile('src/a.test.ts', ['const email = `c${i}' + '@' + 'mail.hu`;']) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      `- e-mail address: ${address('', 'mail.hu')} | src/a.test.ts line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 1 findings in 1 commits, 3 lines scanned',
    ]);
  });

  it('finds an address built by concatenation, with single or double quotes', () => {
    const log = commit({ patch: addFile('src/a.ts', ["const email = name + '" + '@' + "company.hu';", 'const email = name + "' + '@' + 'company.hu";']) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      `- e-mail address: ${address('', 'company.hu')} | src/a.ts line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- e-mail address: ${address('', 'company.hu')} | src/a.ts line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 2 findings in 1 commits, 4 lines scanned',
    ]);
  });

  it('does not take an at sign after a space or at the start of a line for an address with an empty local part', () => {
    const log = commit({
      message: 'Fix the check' + NL + NL + 'It found a fake token before ' + '@' + 'github.com in prose.' + NL,
      patch: addFile('notes.md', ['@' + 'github.com hosts the repo', 'mention ' + '@' + 'company.hu here']),
    });
    expect(checkHistory({ log, head: null })).toEqual({ passed: true, output: ['HISTORY CHECK PASSED: 1 commits, 6 lines scanned'] });
  });

  it('lets through GitHub noreply addresses, the Anthropic noreply address and the reserved domains', () => {
    const allowed = [
      address('98765+someone', 'users.noreply.github.com'),
      address('someone', 'users.noreply.github.com'),
      address('noreply', 'github.com'),
      address('noreply', 'anthropic.com'),
      address('a', 'example.com'),
      address('a', 'mail.example.net'),
      address('a', 'example.org'),
      address('a', 'ugyfel.pelda.example'),
      address('a', 'shop.test'),
      address('a', 'nowhere.invalid'),
      address('a', 'dev.localhost'),
    ];
    const log = commit({
      author: address('root', 'localhost'),
      message: 'Co-Authored-By: Claude <' + address('noreply', 'anthropic.com') + '>' + NL,
      patch: addFile('src/addresses.ts', allowed),
    });
    expect(checkHistory({ log, head: null })).toEqual({ passed: true, output: ['HISTORY CHECK PASSED: 1 commits, 13 lines scanned'] });
  });

  it('does not take a lookalike of a reserved domain for one', () => {
    const log = commit({ patch: addFile('src/a.ts', [address('a', 'example.com.hu'), address('a', 'notexample.com'), address('a', 'test.hu')]) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      `- e-mail address: ${address('a', 'example.com.hu')} | src/a.ts line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- e-mail address: ${address('a', 'notexample.com')} | src/a.ts line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- e-mail address: ${address('a', 'test.hu')} | src/a.ts line 3 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 3 findings in 1 commits, 5 lines scanned',
    ]);
  });

  it('does not take package names, versions, decorators or image file names for addresses', () => {
    const lines = [
      '"@types/node": "^26.6.6",',
      'npx vitest' + '@' + '4.1.12 run',
      '@media (min-width: 40rem) {',
      'node_modules/' + '@' + 'vitejs/plugin-react',
      ...['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'ico'].map((type) => '<img src="logo' + '@' + '2x.' + type + '">'),
    ];
    expect(checkHistory({ log: commit({ patch: addFile('package.json', lines) }), head: null }).passed).toBe(true);
  });
});

describe('the history check, on the historical example.hu exception', () => {
  const OLD = address('anna', 'example.hu');

  it('lets an example.hu address in the history through, and says how many it let through and why', () => {
    const log = commit({ patch: addFile('src/core/engine.test.ts', [OLD, 'const email = `c${i}' + '@' + 'example.hu`;']) });
    expect(checkHistory({ log, head: null })).toEqual({
      passed: true,
      output: [
        'excepted 2: example.hu addresses in the history (test addresses from before the move to a reserved domain)',
        'HISTORY CHECK PASSED: 1 commits, 4 lines scanned',
      ],
    });
  });

  it('finds an example.hu address that is still in the tree of HEAD', () => {
    const grep = [SHA_A + ':src/core/engine.test.ts' + NUL + '12' + NUL + '  email: ' + OLD + ',', SHA_A + ':src/core/engine.test.ts' + NUL + '40' + NUL + 'see the domain example.hu', ''].join(NL);
    const log = commit({ patch: addFile('src/core/engine.test.ts', [OLD]) });
    expect(checkHistory({ log, head: { commit: SHA_A, grep } }).output).toEqual([
      `- e-mail address, example.hu still at HEAD: ${OLD} | src/core/engine.test.ts line 12 | commit aaaaaaaaaaaa | reached from HEAD`,
      'excepted 1: example.hu addresses in the history (test addresses from before the move to a reserved domain)',
      'HISTORY CHECK FAILED: 1 findings in 1 commits, 3 lines scanned',
    ]);
  });

  it('does not print a key in a line of HEAD’s tree as an example.hu address: the history already shows it, masked', () => {
    const line = 'git clone https://' + 'ghp_' + 'H'.repeat(36) + '@' + 'example.hu/o/r.git';
    const log = commit({ patch: addFile('notes.txt', [line]) });
    const grep = SHA_A + ':notes.txt' + NUL + '1' + NUL + line + NL;
    expect(checkHistory({ log, head: { commit: SHA_A, grep } }).output).toEqual([
      '- key ghp_: ghp_*** (40 characters) | notes.txt line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      'HISTORY CHECK FAILED: 1 findings in 1 commits, 3 lines scanned',
    ]);
  });

  it('finds an example.hu address committed at or after the move to a reserved domain, on any branch', () => {
    const log =
      commit({ sha: 'a'.repeat(40), committedAt: MOVE - 1, patch: addFile('src/core/a.test.ts', [OLD]) }) +
      commit({ sha: 'b'.repeat(40), committedAt: MOVE, patch: addFile('src/core/b.test.ts', [OLD]) }) +
      commit({ sha: 'c'.repeat(40), ref: 'refs/heads/second', committedAt: MOVE + 3600, message: 'Write to ' + OLD + NL });
    expect(checkHistory({ log, head: null }).output).toEqual([
      `- e-mail address, example.hu after the move to a reserved domain: ${OLD} | src/core/b.test.ts line 1 | commit bbbbbbbbbbbb | reached from refs/heads/main`,
      `- e-mail address, example.hu after the move to a reserved domain: ${OLD} | commit message line 1 | commit cccccccccccc | reached from refs/heads/second`,
      'excepted 1: example.hu addresses in the history (test addresses from before the move to a reserved domain)',
      'HISTORY CHECK FAILED: 2 findings in 3 commits, 7 lines scanned',
    ]);
  });
});

describe('the history check, on binary files', () => {
  /** The patch of a commit that adds a binary file: git prints no text for it. */
  const addBinary = (path: string): string =>
    [`diff --git a/${path} b/${path}`, 'new file mode 100644', 'index 0000000..1111111', `Binary files /dev/null and b/${path} differ`, ''].join(NL);

  it('counts the images and fonts it could not scan, and finds any other binary file, since it holds text git cannot show', () => {
    const deleted = ['diff --git a/old.bin b/old.bin', 'deleted file mode 100644', 'index 1111111..0000000', 'Binary files a/old.bin and /dev/null differ', ''].join(NL);
    const log =
      commit({ sha: 'a'.repeat(40), patch: addBinary('design/screenshots/hero.png') + addBinary('public/fonts/Inter.WOFF2') + addBinary('a.jpg') }) +
      commit({ sha: 'b'.repeat(40), ref: 'refs/heads/second', patch: addBinary('notes/run.txt') + deleted });
    expect(checkHistory({ log, head: null }).output).toEqual([
      '- binary file: not scanned | notes/run.txt | commit bbbbbbbbbbbb | reached from refs/heads/second',
      'not scanned: 3 binary file changes (images and fonts)',
      'HISTORY CHECK FAILED: 1 findings in 2 commits, 7 lines scanned',
    ]);
  });
});

describe('the history check, on user-folder paths', () => {
  // The backslash comes from its character code, and every path is joined from its parts, so this
  // file holds no user-folder path for the check to find.
  const BS = String.fromCharCode(92);
  const path = (...parts: string[]): string => parts.join('/');

  it('finds a user folder in each form a path takes, the backslash forms included', () => {
    const paths = [
      path('C:', 'Users', 'someone', 'project'),
      ['C:', 'Users', 'someone', 'project'].join(BS),
      ['d:', 'users', 'someone'].join(BS + BS),
      path('', 'c', 'Users', 'someone', 'project'),
      path('', 'home', 'someone', '.config'),
      path('', 'Users', 'someone', 'Desktop'),
    ];
    const log = commit({ patch: addFile('notes.txt', paths.map((folder) => `cd "${folder}"`)) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      `- user-folder path: ${path('C:', 'Users', 'someone')} | notes.txt line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${['C:', 'Users', 'someone'].join(BS)} | notes.txt line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${['d:', 'users', 'someone'].join(BS + BS)} | notes.txt line 3 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${path('', 'c', 'Users', 'someone')} | notes.txt line 4 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${path('', 'home', 'someone')} | notes.txt line 5 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${path('', 'Users', 'someone')} | notes.txt line 6 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 6 findings in 1 commits, 8 lines scanned',
    ]);
  });

  it('finds a user folder and a key standing right after an escape such as a newline in a JSON string', () => {
    const lines = [
      '"out": "saved' + BS + 'n' + ['C:', 'Users', 'someone', 'x.json'].join(BS + BS) + '"',
      '"out": "saved' + BS + 't' + ['C:', 'Users', 'someone', 'x.json'].join(BS) + '"',
      '"err": "bad' + BS + 'n' + 'sk-ant-' + 'api03-' + 'A'.repeat(20) + '"',
      '"err": "bad' + BS + 'r' + 'ghp_' + 'F'.repeat(36) + '"',
    ];
    expect(checkHistory({ log: commit({ patch: addFile('run.json', lines) }), head: null }).output).toEqual([
      `- user-folder path: ${['C:', 'Users', 'someone'].join(BS + BS)} | run.json line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${['C:', 'Users', 'someone'].join(BS)} | run.json line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      '- key sk-ant-: sk-ant-*** (33 characters) | run.json line 3 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key ghp_: ghp_*** (40 characters) | run.json line 4 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      'HISTORY CHECK FAILED: 4 findings in 1 commits, 6 lines scanned',
    ]);
  });

  it('finds a key and a user folder standing right after a JSON unicode escape, and prints no address from the key', () => {
    const lines = [
      '{"a": "' + BS + 'u003c' + 'ghp_' + 'G'.repeat(36) + '@' + 'github.com' + BS + 'u003e"}',
      '"path": "' + BS + 'u00a0' + ['C:', 'Users', 'someone', 'x.json'].join(BS + BS) + '"',
    ];
    expect(checkHistory({ log: commit({ patch: addFile('run.json', lines) }), head: null }).output).toEqual([
      '- key ghp_: ghp_*** (40 characters) | run.json line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      `- user-folder path: ${['C:', 'Users', 'someone'].join(BS + BS)} | run.json line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 2 findings in 1 commits, 4 lines scanned',
    ]);
  });

  it('finds a user folder in a commit message and in a file name', () => {
    const fileName = path('backup', 'home', 'someone', 'a.txt');
    const log = commit({ message: 'Copied from ' + path('C:', 'Users', 'someone', 'old') + NL, patch: addFile(fileName, ['x']) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      `- user-folder path: ${path('C:', 'Users', 'someone')} | commit message line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      `- user-folder path: ${path('', 'home', 'someone')} | ${fileName} (file name) | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 2 findings in 1 commits, 3 lines scanned',
    ]);
  });

  it('does not take a placeholder, an empty user name or a lower-case users segment of a web address for a user folder', () => {
    const lines = [
      path('C:', 'Users', '<you>', 'project'),
      path('', 'home', '$USER', 'x'),
      path('C:', 'Users', '%USERNAME%', 'x'),
      path('', 'home', '...', 'x'),
      'https://api.github.com/users/someone',
      path('C:', 'Users', ''),
    ];
    expect(checkHistory({ log: commit({ patch: addFile('docs/setup.md', lines) }), head: null }).passed).toBe(true);
  });
});

describe('the history check, on keys', () => {
  it('finds each key pattern and shows only its fixed prefix', () => {
    const keys = [
      'apiKey: "' + 'sk-ant-' + 'api03-' + 'x'.repeat(20) + '"',
      'token=' + 'ghp_' + 'A1'.repeat(18),
      'github_pat_' + '11ABC' + '_' + 'z'.repeat(30),
      'aws ' + 'AKIA' + 'ABCDEFGHIJKLMNOP',
      '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----',
      'ANTHROPIC_API_KEY' + '=' + 'whatever-it-is',
      '-----BEGIN ' + 'PGP PRIVATE KEY BLOCK-----',
      'PuTTY-User-Key-File-' + '3: ssh-ed25519',
    ];
    const log = commit({ patch: addFile('.env', keys) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      '- key sk-ant-: sk-ant-*** (33 characters) | .env line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key ghp_: ghp_*** (40 characters) | .env line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key github_pat_: github_pat_*** (47 characters) | .env line 3 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key AKIA: AKIA*** (20 characters) | .env line 4 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- private-key header: -----BEGIN*** (35 characters) | .env line 5 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key ANTHROPIC_API_KEY=: ANTHROPIC_API_KEY=*** (32 characters) | .env line 6 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- private-key header: -----BEGIN*** (37 characters) | .env line 7 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- PuTTY private-key header: PuTTY-User-Key-File-*** (22 characters) | .env line 8 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      'HISTORY CHECK FAILED: 8 findings in 1 commits, 10 lines scanned',
    ]);
  });

  it('does not find AKIA inside base64, where a letter or digit touches it', () => {
    const base64 = 'data:image/png;base64,iVBORw0KGgo' + 'AKIA' + 'ABCDEFGHIJKLMNOP' + 'QRw+/' + 'xAKIA' + 'ABCDEFGHIJKLMNOP';
    expect(checkHistory({ log: commit({ patch: addFile('design/quality/report.html', [base64]) }), head: null }).passed).toBe(true);
  });

  it('does not take a name that only mentions a key for a key', () => {
    const lines = ['needs a key in `' + 'ANTHROPIC_API_KEY' + '`', "process.env['" + 'ANTHROPIC_API_KEY' + "']", 'keys start with ' + 'sk-ant-' + '...', 'ANTHROPIC_API_KEY' + '=' + '$KEY'];
    expect(checkHistory({ log: commit({ patch: addFile('README.md', lines) }), head: null }).passed).toBe(true);
  });

  it('shows a key followed by an at sign and a host only as that key, masked, and never as an address', () => {
    const lines = [
      'git clone https://' + 'ghp_' + 'C'.repeat(36) + '@' + 'github.com/o/r.git',
      'https://' + 'github_pat_' + '11ABC_' + 'd'.repeat(59) + '@' + 'github.com/o/r.git',
      'sk-ant-' + 'api03-' + 'e'.repeat(20) + '@' + 'mail.hu',
    ];
    expect(checkHistory({ log: commit({ patch: addFile('notes.txt', lines) }), head: null }).output).toEqual([
      '- key ghp_: ghp_*** (40 characters) | notes.txt line 1 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key github_pat_: github_pat_*** (76 characters) | notes.txt line 2 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      '- key sk-ant-: sk-ant-*** (33 characters) | notes.txt line 3 | commit aaaaaaaaaaaa | reached from refs/heads/main',
      'HISTORY CHECK FAILED: 3 findings in 1 commits, 5 lines scanned',
    ]);
  });

  it('lets the two known fake test keys through only in their own file, and says why', () => {
    const stopReasonKey = 'sk-ant-' + 'test-key';
    const transportKey = 'sk-ant-' + 'test-0123456789-secret';
    const log =
      commit({ sha: 'a'.repeat(40), patch: addFile('src/model/transport-stop-reason.test.ts', [`apiKey: '${stopReasonKey}'`, `apiKey: '${stopReasonKey}'`]) }) +
      commit({ sha: 'b'.repeat(40), patch: addFile('src/model/transport.test.ts', [`const KEY = '${transportKey}';`, `const OTHER = '${stopReasonKey}';`]) }) +
      commit({ sha: 'c'.repeat(40), patch: addFile('src/model/elsewhere.ts', [`const KEY = '${transportKey}';`]) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      '- key sk-ant-: sk-ant-*** (15 characters) | src/model/transport.test.ts line 2 | commit bbbbbbbbbbbb | reached from refs/heads/main',
      '- key sk-ant-: sk-ant-*** (29 characters) | src/model/elsewhere.ts line 1 | commit cccccccccccc | reached from refs/heads/main',
      'excepted 2: a fake key in the stop-reason transport test (src/model/transport-stop-reason.test.ts)',
      'excepted 1: a fake key in the transport test (src/model/transport.test.ts)',
      'HISTORY CHECK FAILED: 2 findings in 3 commits, 11 lines scanned',
    ]);
  });
});

describe('the history check, on where a finding was reached from', () => {
  it('names the local branch a finding is reachable only from', () => {
    const log =
      commit({ sha: 'a'.repeat(40), ref: 'refs/heads/main', patch: addFile('a.txt', ['clean']) }) +
      commit({ sha: 'b'.repeat(40), ref: 'refs/heads/second', patch: addFile('b.txt', ['token ' + 'ghp_' + 'B'.repeat(36)]) });
    expect(checkHistory({ log, head: null }).output).toEqual([
      '- key ghp_: ghp_*** (40 characters) | b.txt line 1 | commit bbbbbbbbbbbb | reached from refs/heads/second',
      'HISTORY CHECK FAILED: 1 findings in 2 commits, 6 lines scanned',
    ]);
  });
});

describe('the history check, on what it reads of a patch', () => {
  it('reads only added lines, so a line is found once, in the commit that added it', () => {
    const secret = address('office', 'company.hu');
    const patch = [
      'diff --git a/a.txt b/a.txt',
      'index 1111111..2222222 100644',
      '--- a/a.txt',
      '+++ b/a.txt',
      '@@ -3 +2,0 @@',
      '-' + secret,
      '@@ -9,0 +9,2 @@',
      '+--- not a header',
      '++++ b/not a header either',
      '',
    ].join(NL);
    expect(checkHistory({ log: commit({ patch }), head: null })).toEqual({ passed: true, output: ['HISTORY CHECK PASSED: 1 commits, 4 lines scanned'] });
  });

  it('in a merge, reads the lines its resolution added and not those taken from a parent', () => {
    const patch = [
      'diff --cc src/a.ts',
      'index 1111111,2222222..3333333',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@@ -4,1 -4,1 +4,3 @@@',
      ' +' + address('from', 'parent-two.hu'),
      '+ ' + address('from', 'parent-one.hu'),
      '++' + address('added', 'in-merge.hu'),
      '',
    ].join(NL);
    expect(checkHistory({ log: commit({ message: 'Merge' + NL, patch }), head: null }).output).toEqual([
      `- e-mail address: ${address('added', 'in-merge.hu')} | src/a.ts line 6 | commit aaaaaaaaaaaa | reached from refs/heads/main`,
      'HISTORY CHECK FAILED: 1 findings in 1 commits, 3 lines scanned',
    ]);
  });
});
