import { describe, expect, it } from 'vitest';
import { createEngine } from './index';
import type { Engine, OutgoingMessage } from './index';
import { advanceTo, allNudgesAlone, customer, quote, recordingMail, setup } from './test-fakes';

/** Every message key that was sent or proposed, in order. */
function keysHandled(engine: Engine, sent: readonly OutgoingMessage[]): string[] {
  return [...sent.map((m) => m.key), ...engine.view().proposals.map((p) => (p.kind === 'send' ? p.message.key : p.id))];
}

describe('Ledger', () => {
  it('never-event 1: no step is sent twice, even when the engine is rebuilt from its Ledger mid-way', async () => {
    const first = setup({ alone: ['nudge-1', 'nudge-3'] });
    await first.engine.sendQuote(quote('Q-1'));
    await first.engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@pelda.example' }) }));
    await advanceTo(first.engine, 6);

    // Rebuild between step 2 (proposed on day 5) and step 3 (due on day 10), then carry on.
    const mail = recordingMail();
    const resumed = createEngine({ ...first.options, mail, entries: first.engine.ledger() });
    expect(resumed.view()).toEqual(first.engine.view());
    await advanceTo(resumed, 40);

    const handled = [...keysHandled(resumed, [...first.mail.sent, ...mail.sent])].sort();
    expect(handled).toEqual(
      ['nudge:Q-1:1', 'nudge:Q-1:2', 'nudge:Q-1:3', 'nudge:Q-2:1', 'nudge:Q-2:2', 'nudge:Q-2:3'].sort(),
    );
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:3', 'nudge:Q-2:3']);
  });

  it('an engine rebuilt on the day a step is due does not handle that step again', async () => {
    const first = setup({ alone: allNudgesAlone });
    await first.engine.sendQuote(quote('Q-1'));
    await advanceTo(first.engine, 2);
    expect(first.mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1']);

    const mail = recordingMail();
    const resumed = createEngine({ ...first.options, mail, entries: first.engine.ledger() });
    await advanceTo(resumed, 4);
    expect(mail.sent).toEqual([]);
  });

  it('a rebuilt engine has the same view, including decided and withdrawn Proposals and the Approval line', async () => {
    const first = setup();
    await first.engine.sendQuote(quote('Q-1'));
    await first.engine.sendQuote(quote('Q-2', { sentOn: 0 }));
    await advanceTo(first.engine, 2);
    await first.engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    await advanceTo(first.engine, 5); // Q-2's step 1 (P-2) is withdrawn; step 2 is proposed for both
    await first.engine.decide('P-3', { kind: 'send', verdict: 'reject' });
    expect(first.engine.view().proposals.map((p) => [p.id, p.status])).toEqual([
      ['P-1', 'decided'],
      ['P-2', 'withdrawn'],
      ['P-3', 'decided'],
      ['P-4', 'waiting'],
    ]);

    const resumed = createEngine({ ...first.options, entries: first.engine.ledger() });
    expect(resumed.view()).toEqual(first.engine.view());
    expect(resumed.ledger()).toEqual(first.engine.ledger());
  });

  it('numbers Entries from one and records the Demo day of each', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1'));
    await engine.advanceDay();
    await engine.advanceDay();

    expect(engine.ledger().map((e) => [e.seq, e.day, e.type])).toEqual([
      [1, 0, 'ledger-opened'],
      [2, 0, 'quote-sent'],
      [3, 1, 'day-started'],
      [4, 2, 'day-started'],
      [5, 2, 'proposal-raised'],
    ]);
  });

  it('a Quote recorded as sent in the past is dated on the day it was sent', async () => {
    const { engine } = setup();
    await advanceTo(engine, 3);
    await engine.sendQuote(quote('Q-1', { sentOn: -4 }));

    expect(engine.ledger().at(-1)).toMatchObject({ type: 'quote-sent', day: -4, quoteId: 'Q-1' });
    expect(engine.view().quotes[0]?.sentOn).toBe(-4);
  });

  it('entries handed out by ledger() cannot be changed afterwards', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1', { netAmount: 1000 }));
    const entry = engine.ledger()[0] as { netAmount: number };

    expect(() => {
      entry.netAmount = 1;
    }).toThrow();
    expect(engine.view().quotes[0]?.netAmount).toBe(1000);
  });

  it('a resumed engine takes its first day and its Categories from the Ledger, ignoring firstDay and alone', async () => {
    const first = setup({ firstDay: -30, alone: ['nudge-1'] });
    await first.engine.advanceDay();
    const { alone: _alone, firstDay: _firstDay, ...withoutOpening } = first.options;

    const resumed = createEngine({ ...withoutOpening, entries: first.engine.ledger() });
    expect(resumed.view()).toEqual(first.engine.view());
    expect(resumed.view().day).toBe(-29);
    expect(resumed.view().approvalLine['nudge-1'].mode).toBe('alone');

    const overridden = createEngine({ ...withoutOpening, firstDay: 5, alone: ['nudge-2'], entries: first.engine.ledger() });
    expect(overridden.view()).toEqual(first.engine.view());
    expect(overridden.ledger()).toEqual(first.engine.ledger());
  });

  it('refuses to resume from Entries that do not start with the opening Entry', async () => {
    const { engine, options } = setup();
    await engine.advanceDay();
    const renumbered = engine.ledger().slice(1).map((entry, index) => ({ ...entry, seq: index + 1 }));

    expect(() => createEngine({ ...options, entries: renumbered })).toThrow(/ledger-opened/);
  });

  it('refuses to resume from Entries that are not numbered one after another', async () => {
    const { engine, options } = setup();
    await engine.sendQuote(quote('Q-1'));
    await engine.advanceDay();
    const gapped = [engine.ledger()[1]!];

    expect(() => createEngine({ ...options, entries: gapped })).toThrow(/sequence/);
  });

  it('overlapping commands still handle each step once', async () => {
    const { engine, mail } = setup({ alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await engine.advanceDay();

    // Days 2 and 3 started without waiting: both mornings see step 1 as due.
    await Promise.all([engine.advanceDay(), engine.advanceDay()]);

    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1']);
    expect(engine.view().day).toBe(3);
  });
});
