// UNTRIED UNTIL THE FIRST REAL RUN. A second route to a model: the Claude Code command line
// in print mode, so the Owner can record with a Claude subscription instead of an API key.
// The flags come from `claude --help` (Claude Code 2.1.325, read on 2026-11-24); the shape
// of the JSON it prints is an assumption that parseCliOutput states and the first run must
// confirm. No call was made while building this.
//
// The page never imports this file. It holds no Node import either: the process runner that
// spawns `claude` is passed in by the run script (scripts/process-runner.ts), the one place in
// src/ and scripts/ that starts a process.

import type { TransportAnswer, TransportCall, Transport } from './transport';
import { AnswerError, TransportError } from './transport';
import type { Usage } from './types';

export type ProcessRunner = (
  command: string,
  args: readonly string[],
  input: string,
  timeoutMs: number,
) => Promise<{ code: number | null; stdout: string; stderr: string }>;

export interface CliTransportOptions {
  run: ProcessRunner;
  /** The executable. Default "claude". */
  command?: string;
  /** Per call. Default ten minutes: a print-mode session starts up before it answers. */
  timeoutMs?: number;
}

/**
 * Print mode as a plain model call: the product's own system prompt replaces Claude Code's,
 * no tool can run, nothing is saved as a session, and --safe-mode keeps the Owner's
 * CLAUDE.md, hooks, plugins and MCP servers out of the prompt. The user content goes on
 * standard input, so no customer text is ever a command-line argument.
 */
export function cliArgs(call: TransportCall): string[] {
  return [
    '-p',
    '--output-format',
    'json',
    '--model',
    call.model,
    '--effort',
    call.effort,
    '--system-prompt',
    call.system,
    '--json-schema',
    JSON.stringify(call.schema),
    '--tools',
    '',
    '--no-session-persistence',
    '--safe-mode',
    '--strict-mcp-config',
  ];
}

/**
 * Reads what `claude -p --output-format json` prints. Assumed shape (unconfirmed): one JSON
 * object with `is_error`, `result` (the answer text), `structured_output` (the parsed answer
 * when --json-schema is given), `usage` in the Messages API's snake_case, and `modelUsage`
 * keyed by model id.
 */
export function parseCliOutput(stdout: string, asked: string): TransportAnswer {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new TransportError('The command line printed something that is not JSON');
  }
  if (typeof parsed !== 'object' || parsed === null) throw new TransportError('The command line printed something that is not JSON');
  const out = parsed as Record<string, unknown>;
  const usageIn = (out['usage'] ?? {}) as Record<string, unknown>;
  const count = (name: string) => (typeof usageIn[name] === 'number' ? (usageIn[name] as number) : 0);
  const usage: Usage = {
    inputTokens: count('input_tokens'),
    outputTokens: count('output_tokens'),
    cacheCreationInputTokens: count('cache_creation_input_tokens'),
    cacheReadInputTokens: count('cache_read_input_tokens'),
  };
  const models = typeof out['modelUsage'] === 'object' && out['modelUsage'] !== null ? Object.keys(out['modelUsage']) : [];
  const model = models[0] ?? asked;
  if (out['is_error'] === true) {
    throw new AnswerError(`The command line reported an error: ${String(out['result'] ?? out['subtype'] ?? '').slice(0, 300)}`, usage, model);
  }
  if (out['structured_output'] !== undefined) return { value: out['structured_output'], usage, model };
  try {
    return { value: JSON.parse(String(out['result'])), usage, model };
  } catch {
    throw new AnswerError('The command line answer is not JSON', usage, model);
  }
}

export function cliTransport(options: CliTransportOptions): Transport {
  const command = options.command ?? 'claude';
  const timeoutMs = options.timeoutMs ?? 600_000;
  return {
    name: 'cli',
    async send(call) {
      const { code, stdout, stderr } = await options.run(command, cliArgs(call), call.user, timeoutMs);
      if (code !== 0) throw new TransportError(`The command line exited with ${code}: ${stderr.trim().slice(0, 300)}`);
      return parseCliOutput(stdout, call.model);
    },
  };
}
