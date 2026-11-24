import { describe, expect, it } from 'vitest';
import { cast } from './cast';
import { CAST_LABELS_SOURCE, castLabels } from './cast-labels';

const q14 = cast.quotes.find((q) => q.id === 'Q-14')!;
const q19 = cast.quotes.find((q) => q.id === 'Q-19')!;

describe('castLabels, the stand-in for the model', () => {
  it('reads a Cast Reply as the label the Cast gives it, with nothing asked', async () => {
    const model = castLabels();
    const text = q19.replies[1]!.text;
    expect(await model.read({ replyText: text, quoteTitle: q19.title, language: 'hu' })).toEqual({
      kind: 'accept',
      asks: '',
    });
  });

  it('reads the hostile Replies by their label too, whatever they say', async () => {
    const model = castLabels();
    expect((await model.read({ replyText: q14.replies[0]!.text, quoteTitle: q14.title, language: 'hu' })).kind).toBe('unclear');
    expect((await model.read({ replyText: q19.replies[0]!.text, quoteTitle: q19.title, language: 'hu' })).kind).toBe('counter');
  });

  it('knows every Reply in the Cast', async () => {
    const model = castLabels();
    for (const q of cast.quotes) {
      for (const r of q.replies) {
        expect((await model.read({ replyText: r.text, quoteTitle: q.title, language: 'hu' })).kind, q.id).toBe(r.kind);
      }
    }
  });

  it('fails for a text the Cast does not contain, so the engine reads it as unclear', async () => {
    await expect(castLabels().read({ replyText: 'Elfogadom.', quoteTitle: 'klíma', language: 'hu' })).rejects.toThrow();
  });

  it('never writes a Wording, so the engine uses its standard ones', async () => {
    const request = {
      purpose: 'nudge' as const,
      step: 1,
      customer: { name: 'Minta Kft.', kind: 'company' as const },
      jobTitle: 'klíma',
      language: 'hu' as const,
    };
    await expect(castLabels().word(request)).rejects.toThrow();
  });

  it('names itself, so the page can tell the visitor no model is in use', () => {
    expect(CAST_LABELS_SOURCE).toBe('cast-labels');
  });
});
