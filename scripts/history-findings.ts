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
 * full hash, the ref it was reached from (--source), the author's and the committer's e-mail, the
 * committer time in unix seconds and the raw message, each followed by NUL, then its patch. -U0 leaves out context lines, so a line
 * is scanned once, in the commit that added it. A merge shows only what its resolution added
 * (dense combined diff). Renames show as a deletion and an addition, so every added line carries
 * the path it was added under. log.showRoot is pinned on, since with it off in a user's config git
 * shows no patch for a root commit, and its lines would go unscanned.
 */
export const LOG_ARGS: readonly string[] = [
  '-c', 'core.quotepath=off',
  '-c', 'i18n.logOutputEncoding=utf-8',
  '-c', 'log.showRoot=true',
  'log', '--all', '--source', '--encoding=UTF-8', '--no-show-signature', '--no-notes',
  '-p', '-U0', '--diff-merges=dense-combined', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv',
  '--src-prefix=a/', '--dst-prefix=b/',
  '--format=%x00%H%x00%S%x00%ae%x00%ce%x00%ct%x00%B%x00',
];

/** The fields LOG_ARGS prints for each commit, the patch included. */
const FIELDS = 7;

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

/** The FAILED verdict: the lines before it (the findings and the counts), then the verdict line with its reason. */
export function failedVerdict(reason: string, before: readonly string[] = []): HistoryVerdict {
  return { passed: false, output: [...before, `HISTORY CHECK FAILED: ${reason}`] };
}

type Commit = {
  readonly sha: string;
  readonly ref: string;
  readonly author: string;
  readonly committer: string;
  /** The committer time, in unix seconds. */
  readonly committedAt: number;
  readonly message: string;
  readonly patch: string;
};

/** Where a scanned line sits. `file` is set for a line of a file, where the fake-key exceptions apply. */
type Place = { readonly commit: string; readonly ref: string; readonly where: string; readonly file?: string };

type Finding = { readonly kind: string; readonly value: string; readonly place: Place };

// E-mail addresses. The local part may be empty when the at sign follows a character that can end
// code, so an address built in a template literal (an expression right before the at sign) or by
// concatenation (a quote right before it) is found too. An empty local part after whitespace or at
// the start of a line is prose, such as a mention of a domain, and cannot hold an address.
const ADDRESS = new RegExp(
  '(?<![A-Za-z0-9._%+-])(?:[A-Za-z0-9._%+-]+|(?<=[^ ' + TAB + CR + NL + ']))@([A-Za-z0-9-]+(?:[.][A-Za-z0-9-]+)*[.][A-Za-z]{2,})(?![A-Za-z0-9-])',
  'g',
);

const EXAMPLE_HU = 'example.hu addresses in the history (test addresses from before the move to a reserved domain)';

/**
 * When the core's test addresses moved from example.hu to a reserved domain: the committer time of
 * that commit, 2026-11-29T23:43:02+01:00, in unix seconds. An example.hu address in a commit
 * committed before it is historical; one committed at or after it, on any branch, is a finding.
 * The boundary is a time, not ancestry, so an older commit on a branch that never got the move
 * stays historical.
 */
const RESERVED_DOMAIN_MOVE = 1795992182;

/** A "domain" ending in one of these is an image's file name, such as a logo at 2x, not an address. */
const IMAGE_TYPES: readonly string[] = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'ico'];

/** Whether a domain is the given one or one of its subdomains. */
const within = (domain: string, parent: string): boolean => domain === parent || domain.endsWith('.' + parent);

/**
 * What an address is: let through (an image's file name, a GitHub or Anthropic noreply address,
 * a reserved domain), an example.hu address, or a finding.
 */
function classifyAddress(address: string): 'let through' | 'example.hu' | 'finding' {
  const lower = address.toLowerCase();
  const domain = lower.slice(lower.lastIndexOf('@') + 1);
  const topLevel = domain.slice(domain.lastIndexOf('.') + 1);
  if (IMAGE_TYPES.includes(topLevel)) return 'let through';
  if (domain === 'users.noreply.github.com' || lower === 'noreply@github.com') return 'let through';
  if (lower === 'noreply@anthropic.com') return 'let through';
  if (['example.com', 'example.net', 'example.org'].some((reserved) => within(domain, reserved))) return 'let through';
  if (['example', 'test', 'invalid', 'localhost'].includes(topLevel)) return 'let through';
  if (within(domain, 'example.hu')) return 'example.hu';
  return 'finding';
}

/** Binary files with these name endings are images and fonts: counted as not scanned, not findings. */
const MEDIA = /[.](?:png|jpe?g|gif|webp|ico|avif|woff2?|ttf|otf)$/i;

/**
 * A left-hand bound for a pattern: no character of the given class right before it, unless that
 * character ends an escape: a letter escaped by a backslash, as the n of a newline in a JSON
 * string is, or the last hex digit of a unicode escape (backslash, u, four hex digits), as the c
 * of an escaped angle bracket is.
 */
const notAfter = (characters: string): string => '(?<!(?<!' + BS + BS + ')(?<!' + BS + BS + 'u[0-9A-Fa-f]{3})[' + characters + '])';

// User-folder paths: a drive's Users folder with forward slashes or backslashes (one or two, as a
// JSON string escapes them), the same under Git Bash's drive mount, a macOS Users folder and a
// Linux home folder. The match runs to the end of the user name. A name that starts like a
// placeholder or a pattern's syntax (angle bracket, dollar, percent, brace, bracket, parenthesis,
// dot) is not a user name; that also keeps the pattern below from matching its own source.
const SEPARATOR = '[/' + BS + BS + ']+';
const NOT_IN_NAME = '/' + BS + BS + ' ' + TAB + CR + NL + '"' + "'" + '`<>:*?|';
const USER_NAME = '[^' + NOT_IN_NAME + '$%{[().][^' + NOT_IN_NAME + ']*';
const USER_FOLDER = new RegExp(
  '(?:' + notAfter('A-Za-z0-9') + '[A-Za-z]:' + SEPARATOR + '[Uu][Ss][Ee][Rr][Ss]' + SEPARATOR + '|/[A-Za-z]/[Uu]sers/|/Users/|/home/)' + USER_NAME,
  'g',
);

type KeyRule = { readonly kind: string; readonly prefix: string; readonly pattern: RegExp };

/**
 * The key patterns. All but the private-key header have a left-hand bound (notAfter), so a prefix
 * inside a longer word or a run of base64 is not a key. ghp_ and AKIA also have a right-hand bound:
 * no letter or digit may follow them. sk-ant-, github_pat_ and ANTHROPIC_API_KEY= have none and
 * take the whole run of key characters after the prefix. The PuTTY header ends at its colon, and
 * the private-key header is bounded only by its own dashes.
 */
const KEYS: readonly KeyRule[] = [
  { kind: 'key sk-ant-', prefix: 'sk-ant-', pattern: new RegExp(notAfter('A-Za-z0-9_-') + 'sk-ant-[A-Za-z0-9_-]+', 'g') },
  { kind: 'key ghp_', prefix: 'ghp_', pattern: new RegExp(notAfter('A-Za-z0-9_') + 'ghp_[A-Za-z0-9]+(?![A-Za-z0-9_])', 'g') },
  { kind: 'key github_pat_', prefix: 'github_pat_', pattern: new RegExp(notAfter('A-Za-z0-9_') + 'github_pat_[A-Za-z0-9_]+', 'g') },
  { kind: 'key AKIA', prefix: 'AKIA', pattern: new RegExp(notAfter('A-Za-z0-9') + 'AKIA[0-9A-Z]{16}(?![A-Za-z0-9])', 'g') },
  { kind: 'private-key header', prefix: '-----BEGIN', pattern: /-{5}BEGIN[ A-Z0-9]*PRIVATE KEY(?: BLOCK)?-{5}/g },
  { kind: 'PuTTY private-key header', prefix: 'PuTTY-User-Key-File-', pattern: new RegExp(notAfter('A-Za-z0-9') + 'PuTTY-User-Key-File-[0-9]+:', 'g') },
  { kind: 'key ANTHROPIC_API_KEY=', prefix: 'ANTHROPIC_API_KEY=', pattern: new RegExp(notAfter('A-Za-z0-9_') + 'ANTHROPIC_API_KEY=["' + "']?[A-Za-z0-9_-]+", 'g') },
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

type KeyMatch = { readonly rule: KeyRule; readonly match: RegExpExecArray };

/** Every key in a line, with the rule that found it. */
const keysIn = (text: string): readonly KeyMatch[] => KEYS.flatMap((rule) => [...text.matchAll(rule.pattern)].map((match) => ({ rule, match })));

/**
 * Whether a match overlaps none of the keys. An address or a user-folder path that overlaps a key
 * is part of that key (a token before `@host` in a clone URL, say), so it is not reported again:
 * that would print the key's secret part unmasked.
 */
const outsideKeys = (keys: readonly KeyMatch[], match: RegExpExecArray): boolean =>
  keys.every(({ match: key }) => match.index + match[0].length <= key.index || match.index >= key.index + key[0].length);

/** What the scan found, how many of each named exception it let through, and how many images and fonts it could not read. */
class Scan {
  readonly findings: Finding[] = [];
  readonly excepted = new Map<string, number>();
  mediaNotScanned = 0;

  private except(reason: string): void {
    this.excepted.set(reason, (this.excepted.get(reason) ?? 0) + 1);
  }

  /** One address found in a commit committed at `committedAt` (unix seconds). */
  private scanAddress(address: string, place: Place, committedAt: number): void {
    const kind = classifyAddress(address);
    if (kind === 'finding') this.findings.push({ kind: 'e-mail address', value: address, place });
    else if (kind === 'example.hu' && committedAt < RESERVED_DOMAIN_MOVE) this.except(EXAMPLE_HU);
    else if (kind === 'example.hu') this.findings.push({ kind: 'e-mail address, example.hu after the move to a reserved domain', value: address, place });
  }

  /** An author's or committer's e-mail: the whole field is the address. */
  scanField(value: string, place: Place, committedAt: number): void {
    if (value !== '') this.scanAddress(value, place, committedAt);
  }

  /** One line of a message, a file name or an added line. Keys are found first; what overlaps one is not reported again. */
  scanLine(text: string, place: Place, committedAt: number): void {
    const keys = keysIn(text);
    for (const { rule, match } of keys) {
      const fake = FAKE_KEYS.find((key) => key.file === place.file && key.value === match[0]);
      if (fake !== undefined) this.except(fake.reason);
      else this.findings.push({ kind: rule.kind, value: masked(rule, match[0]), place });
    }
    for (const match of text.matchAll(ADDRESS)) if (outsideKeys(keys, match)) this.scanAddress(match[0], place, committedAt);
    for (const match of text.matchAll(USER_FOLDER)) if (outsideKeys(keys, match)) this.findings.push({ kind: 'user-folder path', value: match[0], place });
  }

  /**
   * One line of HEAD's tree: an example.hu address there is a finding, not a historical exception.
   * An address that overlaps a key is not one; the key itself is not reported here, since the
   * history scan already reports it from the commit that added it.
   */
  scanHeadLine(text: string, place: Place): void {
    const keys = keysIn(text);
    for (const match of text.matchAll(ADDRESS)) {
      if (outsideKeys(keys, match) && classifyAddress(match[0]) === 'example.hu') this.findings.push({ kind: 'e-mail address, example.hu still at HEAD', value: match[0], place });
    }
  }

  /**
   * A binary file the commit added or changed, which git shows no text of. An image or a font is
   * counted; any other is a finding, since it may be text git took for binary (UTF-16, say).
   */
  scanBinary(file: string, place: Place): void {
    if (MEDIA.test(file)) this.mediaNotScanned += 1;
    else this.findings.push({ kind: 'binary file', value: 'not scanned', place });
  }
}

/** The log text cut into commits, or why it cannot be read. */
function commits(log: string): readonly Commit[] | string {
  if (log.trim() === '') return [];
  const unreadable = 'the git log output is not in the expected format';
  const fields = log.split(NUL);
  if (fields[0]?.trim() !== '' || (fields.length - 1) % FIELDS !== 0) return unreadable;
  const result: Commit[] = [];
  for (let at = 1; at < fields.length; at += FIELDS) {
    const [sha = '', ref = '', author = '', committer = '', time = '', message = '', patch = ''] = fields.slice(at, at + FIELDS);
    if (!/^[0-9a-f]{40,64}$/.test(sha) || !/^[0-9]+$/.test(time)) return unreadable;
    result.push({ sha, ref, author, committer, committedAt: Number(time), message, patch });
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
 * to every parent. A binary file it cannot read goes to Scan.scanBinary, unless it was deleted.
 * Returns how many lines it scanned: message lines, file names and added lines.
 */
function scanCommit(commit: Commit, scan: Scan): number {
  const at = (where: string, file?: string): Place => ({ commit: commit.sha, ref: commit.ref, where, ...(file === undefined ? {} : { file }) });
  scan.scanField(commit.author, at('author'), commit.committedAt);
  scan.scanField(commit.committer, at('committer'), commit.committedAt);
  let scanned = 0;
  linesOf(commit.message).forEach((line, index) => {
    scan.scanLine(line, at(`commit message line ${index + 1}`), commit.committedAt);
    scanned += 1;
  });
  let file = '';
  // The column prefix of an added line in the current hunk ('+', or one + per parent in a merge);
  // null outside a hunk, in a file's header lines.
  let addedPrefix: string | null = null;
  let lineNumber = 0;
  for (const line of linesOf(commit.patch)) {
    if (line.startsWith('diff ')) {
      addedPrefix = null;
      file = pathOf(line);
      scan.scanLine(file, at(`${file} (file name)`), commit.committedAt);
      scanned += 1;
    } else if (addedPrefix === null && line.startsWith('Binary files ')) {
      if (!line.endsWith(' and /dev/null differ')) scan.scanBinary(file, at(file));
    } else if (line.startsWith('@@')) {
      const columns = (/^@+/.exec(line)?.[0].length ?? 2) - 1;
      addedPrefix = '+'.repeat(columns);
      lineNumber = Number(/[+]([0-9]+)(?:,[0-9]+)? @@/.exec(line)?.[1] ?? 1);
    } else if (addedPrefix !== null && (line.startsWith('+') || line.startsWith('-') || line.startsWith(' '))) {
      const prefix = line.slice(0, addedPrefix.length);
      if (prefix.includes('-')) continue;
      if (prefix === addedPrefix) {
        scan.scanLine(line.slice(addedPrefix.length), at(`${file} line ${lineNumber}`, file), commit.committedAt);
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
    scan.scanHeadLine(rest.join(NUL), { commit: head.commit, ref: 'HEAD', where: `${file} line ${number}` });
  }
}

const findingLine = (finding: Finding): string =>
  `- ${finding.kind}: ${finding.value} | ${finding.place.where} | commit ${finding.place.commit.slice(0, 12)} | reached from ${finding.place.ref}`;

/** Scans the history for e-mail addresses, user-folder paths and keys, and says whether it is safe to make public. */
export function checkHistory(input: HistoryInput): HistoryVerdict {
  const parsed = commits(input.log);
  if (typeof parsed === 'string') return failedVerdict(parsed);
  if (parsed.length === 0) return failedVerdict('no commits scanned');
  const scan = new Scan();
  let lines = 0;
  for (const commit of parsed) lines += scanCommit(commit, scan);
  if (input.head !== null) scanHead(input.head, scan);
  if (lines === 0) return failedVerdict(`0 lines scanned in ${parsed.length} commits`);
  const output = scan.findings.map(findingLine);
  for (const reason of [...FAKE_KEYS.map((key) => key.reason), EXAMPLE_HU]) {
    const count = scan.excepted.get(reason);
    if (count !== undefined) output.push(`excepted ${count}: ${reason}`);
  }
  if (scan.mediaNotScanned > 0) output.push(`not scanned: ${scan.mediaNotScanned} binary file changes (images and fonts)`);
  const counts = `${parsed.length} commits, ${lines} lines scanned`;
  if (scan.findings.length > 0) return failedVerdict(`${scan.findings.length} findings in ${counts}`, output);
  return { passed: true, output: [...output, `HISTORY CHECK PASSED: ${counts}`] };
}
