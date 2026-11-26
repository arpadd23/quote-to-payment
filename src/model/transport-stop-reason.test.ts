// Added by the mutation audit of 2026-11-26. The transport test of a refusal and a cut-off
// answer used bodies whose text was not JSON either, so the "not JSON" branch caught them and
// the stop_reason checks could be deleted unnoticed. A refusal or a cut-off can still carry
// text that parses, and a Reading taken from it would be acted on.

import { describe, expect, it } from 'vitest';
import { AnswerError, apiTransport } from './transport';
import type { FetchLike, TransportCall } from './transport';

const call: TransportCall = {
  model: 'claude-opus-5-5',
  system: 'SYSTEM TEXT',
  user: 'USER TEXT',
  schema: { type: 'object', properties: { kind: { type: 'string' } }, required: ['kind'], additionalProperties: false },
  effort: 'medium',
  maxTokens: 16000,
};

function answering(body: unknown): FetchLike {
  return async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

function bodyWith(stopReason: string, text: string) {
  return {
    id: 'msg_1',
    type: 'message',
    model: 'claude-opus-5-5',
    stop_reason: stopReason,
    content: [{ type: 'text', text }],
    usage: { input_tokens: 120, output_tokens: 30, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}

const noSleep = { sleep: async () => undefined, random: () => 0 };
const PARSEABLE_ACCEPT = JSON.stringify({ kind: 'accept', asks: '' });

describe('the Messages API transport and stop_reason', () => {
  it.each([
    ['refusal', /refusal/],
    ['max_tokens', /max_tokens/],
  ])('refuses an answer that stopped with %s even when its text is valid JSON', async (stopReason, why) => {
    const transport = apiTransport({ apiKey: 'sk-ant-test-key', fetch: answering(bodyWith(stopReason, PARSEABLE_ACCEPT)), ...noSleep });
    const error = await transport.send(call).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AnswerError);
    expect((error as AnswerError).message).toMatch(why);
  });

  it('passes the same text through when the answer ended normally', async () => {
    const transport = apiTransport({ apiKey: 'sk-ant-test-key', fetch: answering(bodyWith('end_turn', PARSEABLE_ACCEPT)), ...noSleep });
    await expect(transport.send(call)).resolves.toMatchObject({ value: { kind: 'accept', asks: '' } });
  });
});
