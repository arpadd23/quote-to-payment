// The one place in src/ and scripts/ that starts a process: the command-line transport's runner, which
// the history check also runs git with.
// Kept out of src/ so the page bundle can never reach child_process.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { ProcessRunner } from '../src/model/cli-transport';

/**
 * Runs a command with no shell, so no argument (the system prompt, the schema) is ever
 * interpreted by one, and feeds `input` on standard input.
 */
export const runProcess: ProcessRunner = (command, args, input, timeoutMs) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, [...args], { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} did not finish within ${timeoutMs} ms`));
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(input, 'utf8');
  });

/**
 * Where the `claude` executable is. On Windows, npm installs only `claude.cmd` on the PATH,
 * which a shell-less spawn cannot run; the real `claude.exe` sits in the package next to it.
 * CLAUDE_BIN overrides the search.
 */
export function resolveClaude(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  const override = env['CLAUDE_BIN'];
  if (override !== undefined && override !== '') return override;
  if (platform !== 'win32') return 'claude';
  for (const dir of (env['PATH'] ?? env['Path'] ?? '').split(delimiter)) {
    if (dir === '') continue;
    const direct = join(dir, 'claude.exe');
    if (existsSync(direct)) return direct;
    if (existsSync(join(dir, 'claude.cmd'))) {
      const packaged = join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
      if (existsSync(packaged)) return packaged;
    }
  }
  return 'claude.exe';
}
