import { describe, expect, it } from 'vitest';
import type { Category } from './index';
import { advanceTo, customer, quote, setup } from './test-fakes';

describe('sendQuote', () => {
  it('records the Quote as open on the current Demo day by default', async () => {
    const { engine } = setup();
    await advanceTo(engine, 3);
    await engine.sendQuote(quote('Q-1'));

    expect(engine.view().quotes).toEqual([
      expect.objectContaining({ id: 'Q-1', sentOn: 3, status: 'open', nudgesSent: [], customer: customer() }),
    ]);
  });

  it('refuses a sentOn later than the current Demo day', async () => {
    const { engine } = setup();
    await advanceTo(engine, 3);

    await expect(engine.sendQuote(quote('Q-1', { sentOn: 4 }))).rejects.toThrow(/after the current Demo day/);
    expect(engine.ledger().filter((e) => e.type === 'quote-sent')).toEqual([]);
  });

  it('refuses a duplicate Quote id', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1'));

    await expect(engine.sendQuote(quote('Q-1', { netAmount: 5 }))).rejects.toThrow(/already sent/);
    expect(engine.view().quotes).toHaveLength(1);
    expect(engine.view().quotes[0]?.netAmount).toBe(100000);
  });

  it.each([0, -1000, 1000.5, Number.NaN])('refuses a net Amount of %d', async (netAmount) => {
    const { engine } = setup();
    await expect(engine.sendQuote(quote('Q-1', { netAmount }))).rejects.toThrow(/whole number of forints/);
  });

  it('refuses a non-whole sentOn', async () => {
    const { engine } = setup();
    await expect(engine.sendQuote(quote('Q-1', { sentOn: -1.5 }))).rejects.toThrow(/whole Day/);
  });

  it('refuses curly braces in a customer name or job title, since they would read as slots', async () => {
    const { engine } = setup();
    await expect(engine.sendQuote(quote('Q-1', { title: 'Klíma {grossAmount}' }))).rejects.toThrow(/curly braces/);
    await expect(
      engine.sendQuote(quote('Q-2', { customer: customer({ name: '{quoteDate}' }) })),
    ).rejects.toThrow(/curly braces/);
  });

  it('a refused command leaves the engine working', async () => {
    const { engine, mail } = setup({ alone: ['nudge-1'] });
    await expect(engine.sendQuote(quote('Q-1', { sentOn: 9 }))).rejects.toThrow();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1']);
  });
});

describe('createEngine', () => {
  it('a new Ledger opens on Demo day 0 with one Entry recording the day and the Categories that go alone', () => {
    const { engine } = setup({ alone: ['nudge-2'] });
    expect(engine.view().day).toBe(0);
    expect(engine.ledger()).toEqual([{ seq: 1, type: 'ledger-opened', day: 0, alone: ['nudge-2'] }]);
  });

  it('a new Ledger starts on firstDay, which may be negative to play in history first', async () => {
    const { engine } = setup({ firstDay: -30 });
    expect(engine.view().day).toBe(-30);
    await engine.advanceDay();
    expect(engine.view().day).toBe(-29);
  });

  it('advanceDay moves the Demo day by one', async () => {
    const { engine } = setup();
    await engine.advanceDay();
    await engine.advanceDay();
    expect(engine.view().day).toBe(2);
  });

  it.each([
    [{ nudgeDays: [] }, /one to three/],
    [{ nudgeDays: [2, 5, 10, 20] }, /one to three/],
    [{ nudgeDays: [5, 2] }, /increasing/],
    [{ nudgeDays: [0, 2] }, /at least 1/],
    [{ quoteExpiresAfterDays: 0 }, /quoteExpiresAfterDays/],
    [{ vatPercent: 27.5 }, /vatPercent/],
    [{ cleanApprovalsToPromote: 0 }, /cleanApprovalsToPromote/],
    [{ cleanApprovalsToPromote: 2.5 }, /cleanApprovalsToPromote/],
    [{ cleanApprovalsToPromote: Number.NaN }, /cleanApprovalsToPromote/],
    [{ paymentTermDays: -1 }, /paymentTermDays/],
    [{ paymentTermDays: 8.5 }, /paymentTermDays/],
    [{ reminderDaysPastDue: [] }, /one or two/],
    [{ reminderDaysPastDue: [3, 7, 10] }, /one or two/],
    [{ reminderDaysPastDue: [7, 3] }, /increasing/],
    [{ reminderDaysPastDue: [0, 3] }, /at least 1/],
    [{ escalateDaysPastDue: 7 }, /escalateDaysPastDue/],
    [{ escalateDaysPastDue: 14.5 }, /escalateDaysPastDue/],
  ])('refuses rules it cannot honour: %o', (rules, message) => {
    expect(() => setup({ rules })).toThrow(message);
  });

  it('refuses an alone list naming something that is not a Category, since it would go into the Ledger', () => {
    expect(() => setup({ alone: ['nudge-9' as Category] })).toThrow(/not a Category/);
  });

  it('refuses a firstDay that is not a whole Day', () => {
    expect(() => setup({ firstDay: -1.5 })).toThrow(/firstDay/);
  });
});

describe('rules', () => {
  it('returns the defaults when nothing is overridden', () => {
    const { engine } = setup();
    expect(engine.rules()).toEqual({
      nudgeDays: [2, 5, 10],
      quoteExpiresAfterDays: 30,
      vatPercent: 27,
      paymentTermDays: 8,
      reminderDaysPastDue: [3, 7],
      escalateDaysPastDue: 14,
      cleanApprovalsToPromote: 5,
    });
  });

  it('returns the rules as resolved, overrides merged onto the defaults', () => {
    const { engine } = setup({ rules: { vatPercent: 5, cleanApprovalsToPromote: 3 } });
    expect(engine.rules()).toMatchObject({ vatPercent: 5, cleanApprovalsToPromote: 3, nudgeDays: [2, 5, 10] });
  });

  it('hands out a copy: changing it changes nothing in the engine', async () => {
    const { engine } = setup();
    const rules = engine.rules() as unknown as { vatPercent: number; nudgeDays: number[] };
    try {
      rules.vatPercent = 99;
      rules.nudgeDays.push(40);
    } catch {
      // A frozen copy is just as good.
    }
    expect(engine.rules().vatPercent).toBe(27);
    expect(engine.rules().nudgeDays).toEqual([2, 5, 10]);
    expect(engine.previewAmounts(100).vatAmount).toBe(27);
  });
});

describe('previewAmounts', () => {
  it('gives net, VAT and gross for a net Amount under the VAT rule, VAT rounded half up', () => {
    const { engine } = setup();
    expect(engine.previewAmounts(527_760)).toEqual({ netAmount: 527_760, vatAmount: 142_495, grossAmount: 670_255 });
    // 0.5 forint of VAT rounds up, 0.49 rounds down.
    expect(engine.previewAmounts(50)).toEqual({ netAmount: 50, vatAmount: 14, grossAmount: 64 });
    expect(engine.previewAmounts(2)).toEqual({ netAmount: 2, vatAmount: 1, grossAmount: 3 });
  });

  it('uses the engine’s own VAT percent', () => {
    const { engine } = setup({ rules: { vatPercent: 5 } });
    expect(engine.previewAmounts(1000)).toEqual({ netAmount: 1000, vatAmount: 50, grossAmount: 1050 });
  });

  it('matches what winning at that agreed net Amount records', async () => {
    const preview = setup().engine.previewAmounts(440_640);
    expect(preview).toEqual({ netAmount: 440_640, vatAmount: 118_973, grossAmount: 559_613 });
  });

  it.each([0, -5, 10.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60])('refuses %d', (net) => {
    const { engine } = setup();
    expect(() => engine.previewAmounts(net)).toThrow(/positive whole number/);
  });

  it('records nothing', () => {
    const { engine } = setup();
    engine.previewAmounts(1000);
    expect(engine.ledger()).toHaveLength(1);
  });
});
