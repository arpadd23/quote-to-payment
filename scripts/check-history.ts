// npx tsx scripts/check-history.ts [<repo path>]
//
// Is the whole git history of the repo (default: the current folder) safe to make public?
// `npm run check:history` runs this on the project; a path runs it on another repo, such as a
// throwaway one. Prints one line per finding and per named exception, then the verdict as the
// last line, HISTORY CHECK PASSED or HISTORY CHECK FAILED; exit code 0 or 1. Read the verdict
// from the text. The logic is in scripts/history-findings.ts; this file only runs git and prints.

import { checkHistory, headGrepArgs, LOG_ARGS } from './history-findings';
import type { HistoryInput } from './history-findings';
import { runProcess } from './process-runner';

const TEN_MINUTES = 10 * 60 * 1000;

/**
 * Runs git in `repo` with no shell. Its output, or why it failed: git could not be started, or
 * exited with a code other than those allowed. `name` says which git run it was.
 */
async function git(name: string, repo: string, args: readonly string[], allowedCodes: readonly number[] = [0]): Promise<{ stdout: string } | { failure: string }> {
  try {
    const result = await runProcess('git', ['-C', repo, ...args], '', TEN_MINUTES);
    if (result.code !== null && allowedCodes.includes(result.code)) return { stdout: result.stdout };
    const said = result.stderr.trim().split(String.fromCharCode(10))[0] ?? '';
    return { failure: `git ${name} exited with code ${result.code}${said === '' ? '' : ': ' + said}` };
  } catch (error) {
    return { failure: `git ${name} could not be run (${error instanceof Error ? error.message : String(error)})` };
  }
}

async function main(repo: string): Promise<{ passed: boolean; output: readonly string[] }> {
  const failed = (reason: string) => ({ passed: false, output: [`HISTORY CHECK FAILED: ${reason}`] });
  const top = await git('rev-parse', repo, ['rev-parse', '--show-toplevel']);
  if ('failure' in top) return failed(top.failure);
  const root = top.stdout.trim();
  const log = await git('log', root, LOG_ARGS);
  if ('failure' in log) return failed(log.failure);
  // An empty repo has no HEAD commit: rev-parse exits 1 and there is no tree to search.
  const headCommit = await git('rev-parse HEAD', root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], [0, 1]);
  if ('failure' in headCommit) return failed(headCommit.failure);
  let head: HistoryInput['head'] = null;
  const commit = headCommit.stdout.trim();
  if (commit !== '') {
    const grep = await git('grep', root, headGrepArgs(commit), [0, 1]);
    if ('failure' in grep) return failed(grep.failure);
    head = { commit, grep: grep.stdout };
  }
  return checkHistory({ log: log.stdout, head });
}

const verdict = await main(process.argv[2] ?? '.');
for (const line of verdict.output) console.log(line);
process.exitCode = verdict.passed ? 0 : 1;
