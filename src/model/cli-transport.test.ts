import { describe, expect, it } from 'vitest';
import { cliArgs, cliTransport, parseCliOutput } from './cli-transport';
import type { ProcessRunner } from './cli-transport';
import type { TransportCall } from './transport';

const call: TransportCall = {
  model: 'claude-opus-5-5',
  system: 'SYSTEM TEXT',
  user: 'USER TEXT',
  schema: { type: 'object', properties: { kind: { type: 'string' } }, required: ['kind'], additionalProperties: false },
  effort: 'medium',
  maxTokens: 16000,
};

// The shape below is what the brief's author expects `claude -p --output-format json` to print.
// It has not been seen from a real run (no model may be called in this slice).
const printed = JSON.stringify({
  type: 'result',
  subtype: 'success',
  is_error: false,
  result: '{"kind":"accept"}',
  structured_output: { kind: 'accept' },
  usage: { input_tokens: 50, output_tokens: 9, cache_creation_input_tokens: 700, cache_read_input_tokens: 10 },
  modelUsage: { 'claude-opus-5-5': { inputTokens: 50, outputTokens: 9 } },
  total_cost_usd: 0.004,
});

describe('the Claude Code command-line transport', () => {
  it('runs print mode with no tools, no session, no customisations, the system prompt and the schema', () => {
    const args = cliArgs(call);
    expect(args.slice(0, 1)).toEqual(['-p']);
    const pair = (flag: string) => args[args.indexOf(flag) + 1];
    expect(pair('--output-format')).toBe('json');
    expect(pair('--model')).toBe('claude-opus-5-5');
    expect(pair('--effort')).toBe('medium');
    expect(pair('--system-prompt')).toBe('SYSTEM TEXT');
    expect(JSON.parse(pair('--json-schema') ?? '')).toEqual(call.schema);
    expect(pair('--tools')).toBe('');
    expect(args).toEqual(expect.arrayContaining(['--no-session-persistence', '--safe-mode', '--strict-mcp-config']));
    expect(args.join(' ')).not.toContain('USER TEXT');
  });

  it('sends the user content on standard input and reads the structured answer', async () => {
    const runs: { command: string; args: readonly string[]; input: string }[] = [];
    const run: ProcessRunner = async (command, args, input) => {
      runs.push({ command, args, input });
      return { code: 0, stdout: printed, stderr: '' };
    };
    const answer = await cliTransport({ run, command: 'claude' }).send(call);
    expect(runs[0]?.input).toBe('USER TEXT');
    expect(runs[0]?.command).toBe('claude');
    expect(answer).toEqual({
      value: { kind: 'accept' },
      model: 'claude-opus-5-5',
      usage: { inputTokens: 50, outputTokens: 9, cacheCreationInputTokens: 700, cacheReadInputTokens: 10 },
    });
  });

  it('falls back to parsing the result text when there is no structured output', () => {
    const plain = JSON.parse(printed) as Record<string, unknown>;
    delete plain['structured_output'];
    expect(parseCliOutput(JSON.stringify(plain), 'claude-opus-5-5').value).toEqual({ kind: 'accept' });
  });

  it('fails on an error result, a non-zero exit and output that is not JSON', async () => {
    expect(() => parseCliOutput(JSON.stringify({ type: 'result', is_error: true, result: 'Credit balance is too low' }), 'm')).toThrow(/Credit balance/);
    expect(() => parseCliOutput('not json', 'm')).toThrow(/not JSON/);
    const failing: ProcessRunner = async () => ({ code: 1, stdout: '', stderr: 'Not logged in' });
    await expect(cliTransport({ run: failing }).send(call)).rejects.toThrow(/exited with 1: Not logged in/);
  });
});
