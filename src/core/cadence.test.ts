import { describe, expect, it } from 'vitest';
import { advanceTo, allNudgesAlone, quote, setup } from './test-fakes';

describe('Cadence', () => {
  it('a Quote sent on day 0 is nudged on days 2, 5 and 10 and on no other day', async () => {
    const { engine, mail } = setup({ alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));

    const sentOnDay: Record<number, string[]> = {};
    for (let day = 1; day <= 35; day++) {
      const before = mail.sent.length;
      await engine.advanceDay();
      const today = mail.sent.slice(before).map((m) => m.key);
      if (today.length > 0) sentOnDay[day] = today;
    }

    expect(sentOnDay).toEqual({
      2: ['nudge:Q-1:1'],
      5: ['nudge:Q-1:2'],
      10: ['nudge:Q-1:3'],
    });
  });

  it('a Category that asks raises a Proposal on the due day instead of sending', async () => {
    const { engine, mail } = setup();
    await engine.sendQuote(quote('Q-1'));

    await advanceTo(engine, 1);
    expect(engine.view().proposals).toEqual([]);

    await advanceTo(engine, 2);
    expect(mail.sent).toEqual([]);
    const proposals = engine.view().proposals;
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      kind: 'send',
      purpose: 'nudge',
      step: 1,
      about: 'Q-1',
      status: 'waiting',
      raisedOn: 2,
      reason: 'category-asks',
      message: { key: 'nudge:Q-1:1', to: 'kovacs.peter@pelda.example' },
    });
  });

  it('catch-up: a Quote recorded six days back gets only step 2 on the next morning run, and step 1 never', async () => {
    const { engine, mail } = setup({ alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1', { sentOn: -6 }));

    await engine.advanceDay();
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:2']);

    await advanceTo(engine, 40);
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:2', 'nudge:Q-1:3']);
    expect(engine.view().quotes[0]?.nudgesSent).toEqual([2, 3]);
  });

  it('catch-up for a Category that asks: one Proposal for the latest step only', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1', { sentOn: -12 }));
    await engine.advanceDay();

    expect(engine.view().proposals.map((p) => (p.kind === 'send' ? p.step : 0))).toEqual([3]);
  });

  it('a waiting Proposal for step 1 is withdrawn when step 2 comes due', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 4);
    expect(engine.view().proposals.map((p) => p.status)).toEqual(['waiting']);

    await advanceTo(engine, 5);
    const proposals = engine.view().proposals;
    expect(proposals.map((p) => [p.kind === 'send' && p.step, p.status])).toEqual([
      [1, 'withdrawn'],
      [2, 'waiting'],
    ]);
    await expect(engine.decide(proposals[0]!.id, { kind: 'send', verdict: 'approve' })).rejects.toThrow(/withdrawn/);
  });

  it('a withdrawal for a later step touches only Proposals about the same Quote', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 3);
    await engine.sendQuote(quote('Q-2', { sentOn: 1 }));
    await advanceTo(engine, 5);

    // Q-1 reaches step 2 on day 5; Q-2's step 1 (raised on day 3) must stay waiting.
    expect(engine.view().proposals.map((p) => [p.kind === 'send' && p.about, p.kind === 'send' && p.step, p.status])).toEqual([
      ['Q-1', 1, 'withdrawn'],
      ['Q-2', 1, 'waiting'],
      ['Q-1', 2, 'waiting'],
    ]);
  });

  it('a rejected step is not proposed again and the next step still comes due', async () => {
    const { engine, mail } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'send', verdict: 'reject' });

    await advanceTo(engine, 4);
    expect(engine.view().proposals).toHaveLength(1);
    await advanceTo(engine, 5);
    expect(engine.view().proposals.map((p) => [p.kind === 'send' && p.step, p.status])).toEqual([
      [1, 'decided'],
      [2, 'waiting'],
    ]);
    expect(mail.sent).toEqual([]);
  });

  it('never-event 2: nothing is sent or proposed about an expired Quote, and its waiting Proposal is withdrawn', async () => {
    const { engine, mail } = setup({ rules: { nudgeDays: [2, 5, 29] }, alone: ['nudge-1', 'nudge-2'] });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 29);
    const waiting = engine.view().proposals.filter((p) => p.status === 'waiting');
    expect(waiting.map((p) => p.kind === 'send' && p.step)).toEqual([3]);

    await advanceTo(engine, 30);
    expect(engine.view().quotes[0]?.status).toBe('expired');
    expect(engine.view().proposals.map((p) => p.status)).toEqual(['withdrawn']);

    const sentBefore = mail.sent.length;
    await expect(engine.decide(waiting[0]!.id, { kind: 'send', verdict: 'approve' })).rejects.toThrow(/withdrawn/);
    await advanceTo(engine, 60);
    expect(mail.sent).toHaveLength(sentBefore);
    expect(engine.view().proposals).toHaveLength(1);
  });

  it('a step due on the day a Quote expires is not handled: expiry runs first', async () => {
    const { engine, mail } = setup({ rules: { nudgeDays: [2, 5, 30] }, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 31);

    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1', 'nudge:Q-1:2']);
  });

  it('a Quote recorded with a sentOn beyond its expiry is expired on the next morning run, unnudged', async () => {
    const { engine, mail } = setup({ alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1', { sentOn: -45 }));
    await engine.advanceDay();

    expect(engine.view().quotes[0]?.status).toBe('expired');
    expect(mail.sent).toEqual([]);
    expect(engine.view().proposals).toEqual([]);
  });

  it('follows overridden Cadence days and expiry', async () => {
    const { engine, mail } = setup({ rules: { nudgeDays: [1, 3], quoteExpiresAfterDays: 4 }, alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 10);

    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1', 'nudge:Q-1:2']);
    expect(engine.ledger().find((e) => e.type === 'quote-expired')?.day).toBe(4);
  });

  it('a Quote expires thirty days after it was sent', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1'));

    await advanceTo(engine, 29);
    expect(engine.view().quotes[0]?.status).toBe('open');
    await advanceTo(engine, 30);
    expect(engine.view().quotes[0]?.status).toBe('expired');
  });
});
