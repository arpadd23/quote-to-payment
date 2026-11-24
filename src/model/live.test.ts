import { describe, expect, it } from 'vitest';
import { createEngine } from '../core/index';
import type { Customer, WordingRequest } from '../core/index';
import { simulatedInvoicing, simulatedMail } from '../demo/simulated';
import { askWording, liveModel } from './live';
import { READING_SCHEMA, WORDING_SCHEMA } from './prompts';
import { scriptedTransport } from './transport';

const options = { readingModel: 'claude-opus-5-5', wordingModel: 'claude-opus-5-5', effort: 'medium' as const };
const input = { replyText: 'Rendben, megrendelem.', quoteTitle: 'egy split klíma telepítése', language: 'hu' as const };
const request: WordingRequest = {
  purpose: 'nudge',
  step: 1,
  customer: { name: 'Bakó Ferenc', kind: 'person' },
  jobTitle: 'egy split klíma telepítése',
  language: 'hu',
};

describe('liveModel', () => {
  it('passes a good Reading through, asked with the Reading prompt and schema', async () => {
    const fake = scriptedTransport(() => ({ kind: 'accept', asks: 'Az ügyfél megrendeli a munkát.' }));
    await expect(liveModel(fake, options).read(input)).resolves.toEqual({ kind: 'accept', asks: 'Az ügyfél megrendeli a munkát.' });
    expect(fake.calls[0]).toMatchObject({ model: 'claude-opus-5-5', effort: 'medium', schema: READING_SCHEMA });
    expect(fake.calls[0]?.user).toContain(input.replyText);
  });

  it('passes a good Wording through, with nothing but its subject and body', async () => {
    const fake = scriptedTransport(() => ({ subject: 'Ajánlatunk', body: 'Tisztelt Bakó Ferenc!', extra: 'dropped' }));
    await expect(liveModel(fake, options).word(request)).resolves.toEqual({ subject: 'Ajánlatunk', body: 'Tisztelt Bakó Ferenc!' });
    expect(fake.calls[0]).toMatchObject({ schema: WORDING_SCHEMA });
  });

  it.each([
    ['not an object', 'accept'],
    ['null', null],
    ['an unknown kind', { kind: 'maybe', asks: 'x' }],
    ['a kind that is not text', { kind: 1, asks: 'x' }],
    ['asks that is not text', { kind: 'accept', asks: 7 }],
    ['asks missing', { kind: 'accept' }],
  ])('throws on a Reading that is %s', async (_what, value) => {
    await expect(liveModel(scriptedTransport(() => value), options).read(input)).rejects.toThrow(/Reading/);
  });

  it.each([
    ['not an object', 'Hello'],
    ['without a body', { subject: 'Tárgy' }],
    ['with a subject that is not text', { subject: 3, body: 'x' }],
  ])('throws on a Wording that is %s', async (_what, value) => {
    await expect(liveModel(scriptedTransport(() => value), options).word(request)).rejects.toThrow(/Wording/);
  });

  it('throws when the transport fails', async () => {
    const down = scriptedTransport(() => new Error('network down'));
    await expect(liveModel(down, options).read(input)).rejects.toThrow('network down');
    await expect(liveModel(down, options).word(request)).rejects.toThrow('network down');
  });

  it('lets the engine fall back as designed when the model answers nonsense', async () => {
    const nonsense = scriptedTransport(() => ({ nonsense: true }));
    const engine = createEngine({
      model: liveModel(nonsense, options),
      mail: simulatedMail(),
      invoicing: simulatedInvoicing({ prefix: 'HK', year: 2026 }),
      language: 'hu',
      startDate: '2026-06-01',
      signature: 'Hűsfalvi Gergő, ügyvezető',
    });
    const customer: Customer = { id: 'C-1', name: 'Bakó Ferenc', kind: 'person', email: 'bako@example.test' };
    await engine.sendQuote({ id: 'Q-1', customer, title: 'egy split klíma telepítése', netAmount: 400_000 });
    await engine.receiveReply('Q-1', 'Rendben, megrendelem.');
    await engine.sendQuote({ id: 'Q-2', customer, title: 'egy split klíma telepítése', netAmount: 400_000 });
    await engine.advanceDay();
    await engine.advanceDay();

    const types = engine.ledger().map((entry) => entry.type);
    expect(types).toContain('reading-failed');
    expect(types).toContain('model-failed');
    const view = engine.view();
    expect(view.quotes.find((q) => q.id === 'Q-1')?.replies[0]?.reading.kind).toBe('unclear');
    const nudge = view.proposals.find((p) => p.kind === 'send');
    expect(nudge?.kind === 'send' && nudge.wording.subject).toMatch(/^Megérkezett az ajánlatunk/);
  });
});

describe('askWording', () => {
  it('reports the usage and the model that answered, and adds a guard finding to the prompt', async () => {
    const fake = scriptedTransport(() => ({ subject: 'S', body: 'B' }));
    const answer = await askWording(fake, options, request, { code: 'digit', found: '3' });
    expect(answer).toEqual({ value: { subject: 'S', body: 'B' }, model: 'claude-opus-5-5', usage: { inputTokens: 100, outputTokens: 20, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 } });
    expect(fake.calls[0]?.user).toContain('"3"');
  });
});
