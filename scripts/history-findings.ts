// The logic behind `npm run check:history`: is the whole git history safe to make public? It looks
// for e-mail addresses, user-folder paths and keys in every commit reachable from any ref, local
// branches included. Pure: scripts/check-history.ts runs git with the arguments below and prints
// the lines.
//
// No pattern or text here names a person or a folder, and none matches its own source: a literal
// dot is written [.], a boundary is a lookaround over a character class, and the backslash is
// built from its character code.

const NUL = String.fromCharCode(0);
const TAB = String.fromCharCode(9);
const NL = String.fromCharCode(10);
const CR = String.fromCharCode(13);
const BS = String.fromCharCode(92);

/**
 * The `git log` arguments whose output checkHistory reads. Each commit is printed as NUL, the
 * full hash, the ref it was reached from (--source), the author's and the committer's e-mail and
 * the raw message, each followed by NUL, then its patch. -U0 leaves out context lines, so a line
 * is scanned once, in the commit that added it. A merge shows only what its resolution added
 * (dense combined diff). Renames show as a deletion and an addition, so every added line carries
 * the path it was added under.
 */
export const LOG_ARGS: readonly string[] = [
  '-c', 'core.quotepath=off',
  '-c', 'i18n.logOutputEncoding=utf-8',
  'log', '--all', '--source', '--encoding=UTF-8', '--no-show-signature', '--no-notes',
  '-p', '-U0', '--diff-merges=dense-combined', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv',
  '--src-prefix=a/', '--dst-prefix=b/',
  '--format=%x00%H%x00%S%x00%ae%x00%ce%x00%B%x00',
];

/**
 * The `git grep` arguments that list the lines of a commit's tree mentioning example.hu, as
 * `<commit>:<path>` NUL `<line number>` NUL `<line>`. Exit code 1 means no line matched.
 */
export function headGrepArgs(commit: string): readonly string[] {
  return ['-c', 'core.quotepath=off', 'grep', '--no-color', '-I', '-n', '--null', '-i', '-F', '-e', 'example.hu', commit];
}

/**
 * What the command gives the check: the log text, and HEAD's commit with the headGrepArgs output
 * of its tree, or null when the repo has no HEAD commit.
 */
export type HistoryInput = { readonly log: string; readonly head: { readonly commit: string; readonly grep: string } | null };

/** The lines the check prints, the last being the verdict, and whether it passed. */
export type HistoryVerdict = { readonly passed: boolean; readonly output: readonly string[] };

type Commit = { readonly sha: string; readonly ref: string; readonly author: string; readonly committer: string; readonly message: string; readonly patch: string };

/** Where a scanned line sits. `file` is set for a line of a file, where the fake-key exceptions apply. */
type Place = { readonly commit: string; readonly ref: string; readonly where: string; readonly file?: string };

type Finding = { readonly kind: string; readonly value: string; readonly place: Place };

// E-mail addresses. The local part may be empty, so an address built in a template literal, with
// an expression right before the at sign, is found too.
const ADDRESS = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:[.][A-Za-z0-9-]+)*[.][A-Za-z]{2,})(?![A-Za-z0-9-])/g;

const EXAMPLE_HU = 'example.hu addresses in the history (test addresses from before the move to a reserved domain)';

/** Whether a domain is the given one or one of its subdomains. */
const within = (domain: string, parent: string): boolean => domain === parent || domain.endsWith('.' + parent);

/** Why an address is let through: 'allowed' for the generic kinds, a named reason for example.hu, null for a finding. */
function addressException(address: string): 'allowed' | typeof EXAMPLE_HU | null {
  const lower = address.toLowerCase();
  const domain = lower.slice(lower.lastIndexOf('@') + 1);
  if (domain === 'users.noreply.github.com') return 'allowed';
  if (lower === 'noreply@anthropic.com') return 'allowed';
  if (['example.com', 'example.net', 'example.org'].some((reserved) => within(domain, reserved))) return 'allowed';
  if (['example', 'test', 'invalid', 'localhost'].includes(domain.slice(domain.lastIndexOf('.') + 1))) return 'allowed';
  if (within(domain, 'example.hu')) return EXAMPLE_HU;
  return null;
}

// User-folder paths: a drive's Users folder with forward slashes or backslashes (one or two, as a
// JSON string escapes them), the same under Git Bash's drive mount, a macOS Users folder and a
// Linux home folder. The match runs to the end of the user name. A name that starts like a
// placeholder or a pattern's syntax (angle bracket, dollar, percent, brace, bracket, parenthesis,
// dot) is not a user name; that also keeps the pattern below from matching its own source.
const SEPARATOR = '[/' + BS + BS + ']+';
const NOT_IN_NAME = '/' + BS + BS + ' ' + TAB + CR + NL + '"' + "'" + '`<>:*?|';
const USER_NAME = '[^' + NOT_IN_NAME + '$%{[().][^' + NOT_IN_NAME + ']*';
const USER_FOLDER = new RegExp(
  '(?:(?<![A-Za-z0-9])[A-Za-z]:' + SEPARATOR + '[Uu][Ss][Ee][Rr][Ss]' + SEPARATOR + '|/[A-Za-z]/[Uu]sers/|/Users/|/home/)' + USER_NAME,
  'g',
);

type KeyRule = { readonly kind: string; readonly prefix: string; readonly pattern: RegExp };

/** The key patterns. Each is bounded on both sides, so a run of base64 does not produce one by chance. */
const KEYS: readonly KeyRule[] = [
  { kind: 'key sk-ant-', prefix: 'sk-ant-', pattern: /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]+/g },
  { kind: 'key ghp_', prefix: 'ghp_', pattern: /(?<![A-Za-z0-9_])ghp_[A-Za-z0-9]+(?![A-Za-z0-9_])/g },
  { kind: 'key github_pat_', prefix: 'github_pat_', pattern: /(?<![A-Za-z0-9_])github_pat_[A-Za-z0-9_]+/g },
  { kind: 'key AKIA', prefix: 'AKIA', pattern: /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![A-Za-z0-9])/g },
  { kind: 'private-key header', prefix: '-----BEGIN', pattern: /-{5}BEGIN[ A-Z0-9]*PRIVATE KEY-{5}/g },
  { kind: 'key ANTHROPIC_API_KEY=', prefix: 'ANTHROPIC_API_KEY=', pattern: /(?<![A-Za-z0-9_])ANTHROPIC_API_KEY=["']?[A-Za-z0-9_-]+/g },
];

/** The two fake keys the transport tests use, each let through only in its own file. */
const FAKE_KEYS: readonly { readonly file: string; readonly value: string; readonly reason: string }[] = [
  {
    file: 'src/model/transport-stop-reason.test.ts',
    value: 'sk-ant-' + 'test-key',
    reason: 'a fake key in the stop-reason transport test (src/model/transport-stop-reason.test.ts)',
  },
  {
    file: 'src/model/transport.test.ts',
    value: 'sk-ant-' + 'test-0123456789-secret',
    reason: 'a fake key in the transport test (src/model/transport.test.ts)',
  },
];

/** A key is shown only by its pattern's fixed prefix and its length. */
const masked = (rule: KeyRule, value: string): string => `${rule.prefix}*** (${value.length} characters)`;

/** What the scan found, and how many of each named exception it let through. */
class Scan {
  readonly findings: Finding[] = [];
  readonly excepted = new Map<string, number>();

  private except(reason: string): void {
    this.excepted.set(reason, (this.excepted.get(reason) ?? 0) + 1);
  }

  /** An author's or committer's e-mail: the whole field is the address. */
  field(value: string, place: Place): void {
    if (value === '') return;
    const exception = addressException(value);
    if (exception === null) this.findings.push({ kind: 'e-mail address', value, place });
    else if (exception !== 'allowed') this.except(exception);
  }

  /** One line of a message, a file name or an added line. */
  line(text: string, place: Place): void {
    for (const match of text.matchAll(ADDRESS)) {
      const exception = addressException(match[0]);
      if (exception === null) this.findings.push({ kind: 'e-mail address', value: match[0], place });
      else if (exception !== 'allowed') this.except(exception);
    }
    for (const match of text.matchAll(USER_FOLDER)) this.findings.push({ kind: 'user-folder path', value: match[0], place });
    for (const rule of KEYS) {
      for (const match of text.matchAll(rule.pattern)) {
        const fake = FAKE_KEYS.find((key) => key.file === place.file && key.value === match[0]);
        if (fake !== undefined) this.except(fake.reason);
        else this.findings.push({ kind: rule.kind, value: masked(rule, match[0]), place });
      }
    }
  }

  /** One line of HEAD's tree: an example.hu address there is a finding, not a historical exception. */
  headLine(text: string, place: Place): void {
    for (const match of text.matchAll(ADDRESS)) {
      if (addressException(match[0]) === EXAMPLE_HU) this.findings.push({ kind: 'e-mail address, example.hu still at HEAD', value: match[0], place });
    }
  }
}

/** The log text cut into commits, or why it cannot be read. */
function commits(log: string): readonly Commit[] | string {
  if (log.trim() === '') return [];
  const unreadable = 'the git log output is not in the expected format';
  const fields = log.split(NUL);
  if (fields[0]?.trim() !== '' || (fields.length - 1) % 6 !== 0) return unreadable;
  const result: Commit[] = [];
  for (let at = 1; at < fields.length; at += 6) {
    const [sha = '', ref = '', author = '', committer = '', message = '', patch = ''] = fields.slice(at, at + 6);
    if (!/^[0-9a-f]{40,64}$/.test(sha)) return unreadable;
    result.push({ sha, ref, author, committer, message, patch });
  }
  return result;
}

/** The lines of a text, without the empty line after its last newline. */
function linesOf(text: string): string[] {
  const lines = text.split(NL);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * The path a file's `diff` header names. With renames off, the a/ and b/ paths of a plain diff
 * are the same, which tells where one ends even when it holds a space. A header it cannot split
 * (a quoted path) is scanned whole.
 */
function pathOf(header: string): string {
  for (const combined of ['diff --cc ', 'diff --combined ']) if (header.startsWith(combined)) return header.slice(combined.length);
  const pair = header.slice('diff --git '.length);
  const length = (pair.length - ' b/'.length - 'a/'.length) / 2;
  const path = pair.slice('a/'.length, 'a/'.length + length);
  return pair === `a/${path} b/${path}` ? path : header.slice('diff '.length);
}

/**
 * Scans one commit: its author, committer and message, then its patch. In the patch it reads each
 * file's name and the lines the commit added: in a hunk of a plain diff those that start with +,
 * in a merge's combined diff (one column per parent) those with + in every column, that is, new
 * to every parent. Returns how many lines it scanned: message lines, file names and added lines.
 */
function scanCommit(commit: Commit, scan: Scan): number {
  const at = (where: string, file?: string): Place => ({ commit: commit.sha, ref: commit.ref, where, ...(file === undefined ? {} : { file }) });
  scan.field(commit.author, at('author'));
  scan.field(commit.committer, at('committer'));
  let scanned = 0;
  linesOf(commit.message).forEach((line, index) => {
    scan.line(line, at(`commit message line ${index + 1}`));
    scanned += 1;
  });
  let file = '';
  let added: string | null = null;
  let lineNumber = 0;
  for (const line of linesOf(commit.patch)) {
    if (line.startsWith('diff ')) {
      added = null;
      file = pathOf(line);
      scan.line(file, at(`${file} (file name)`));
      scanned += 1;
    } else if (line.startsWith('@@')) {
      const columns = (/^@+/.exec(line)?.[0].length ?? 2) - 1;
      added = '+'.repeat(columns);
      lineNumber = Number(/[+]([0-9]+)(?:,[0-9]+)? @@/.exec(line)?.[1] ?? 1);
    } else if (added !== null && (line.startsWith('+') || line.startsWith('-') || line.startsWith(' '))) {
      const prefix = line.slice(0, added.length);
      if (prefix.includes('-')) continue;
      if (prefix === added) {
        scan.line(line.slice(added.length), at(`${file} line ${lineNumber}`, file));
        scanned += 1;
      }
      lineNumber += 1;
    }
  }
  return scanned;
}

/** Scans the lines headGrepArgs listed from HEAD's tree. */
function scanHead(head: NonNullable<HistoryInput['head']>, scan: Scan): void {
  for (const line of linesOf(head.grep)) {
    const [name = '', number = '', ...rest] = line.split(NUL);
    const file = name.slice(name.indexOf(':') + 1);
    scan.headLine(rest.join(NUL), { commit: head.commit, ref: 'HEAD', where: `${file} line ${number}` });
  }
}

const findingLine = (finding: Finding): string =>
  `- ${finding.kind}: ${finding.value} | ${finding.place.where} | commit ${finding.place.commit.slice(0, 12)} | reached from ${finding.place.ref}`;

/** Scans the history for e-mail addresses, user-folder paths and keys, and says whether it is safe to make public. */
export function checkHistory(input: HistoryInput): HistoryVerdict {
  const parsed = commits(input.log);
  if (typeof parsed === 'string') return { passed: false, output: [`HISTORY CHECK FAILED: ${parsed}`] };
  if (parsed.length === 0) return { passed: false, output: ['HISTORY CHECK FAILED: no commits scanned'] };
  const scan = new Scan();
  let lines = 0;
  for (const commit of parsed) lines += scanCommit(commit, scan);
  if (input.head !== null) scanHead(input.head, scan);
  if (lines === 0) return { passed: false, output: [`HISTORY CHECK FAILED: 0 lines scanned in ${parsed.length} commits`] };
  const output = scan.findings.map(findingLine);
  for (const reason of [...FAKE_KEYS.map((key) => key.reason), EXAMPLE_HU]) {
    const count = scan.excepted.get(reason);
    if (count !== undefined) output.push(`excepted ${count}: ${reason}`);
  }
  const counts = `${parsed.length} commits, ${lines} lines scanned`;
  if (scan.findings.length > 0) return { passed: false, output: [...output, `HISTORY CHECK FAILED: ${scan.findings.length} findings in ${counts}`] };
  return { passed: true, output: [...output, `HISTORY CHECK PASSED: ${counts}`] };
}
