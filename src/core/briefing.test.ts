import { describe, expect, it } from 'vitest';
import type { Briefing, Engine, MoneyPath } from './index';
import { advanceTo, customer, loseByApproval, quote, readingModel, rebuilt, recordingInvoicing, setup, winByApproval } from './test-fakes';
import type { Setup } from './test-fakes';

const ACCEPT = 'Elfogadjuk.';
const DECLINE = 'Köszönjük, de nem kérjük.';
const COUNTER = 'Kaphatnánk kedvezményt?';

/** Reads a Reply by its text, so the story says what each customer meant. */
const storyModel = readingModel(({ replyText }) => ({
  kind: replyText === ACCEPT ? 'accept' : replyText === DECLINE ? 'decline' : 'counter',
  asks: '',
}));

function storySetup(): Setup {
  return setup({ model: storyModel, invoicing: recordingInvoicing(), alone: ['nudge-1', 'nudge-2', 'nudge-3', 'reminder-1'] });
}

const people = {
  acs: customer({ id: 'C-1', name: 'Ács Bt.', kind: 'company', email: 'acs@pelda.example' }),
  bodnar: customer({ id: 'C-2', name: 'Bodnár Anna', email: 'bodnar@pelda.example' }),
  csizmar: customer({ id: 'C-3', name: 'Csizmár Kft.', kind: 'company', email: 'csizmar@pelda.example' }),
  denes: customer({ id: 'C-4', name: 'Dénes Ferenc', email: 'denes@pelda.example' }),
  erdos: customer({ id: 'C-5', name: 'Erdős Zrt.', kind: 'company', email: 'erdos@pelda.example' }),
  feher: customer({ id: 'C-6', name: 'Fehér Gábor', email: 'feher@pelda.example' }),
  gal: customer({ id: 'C-7', name: 'Gál Edit', email: 'gal@pelda.example' }),
};

/**
 * Three weeks at the installer. Gross Amounts at 27%: Q-1 127 000, Q-2 254 000 (won at an
 * agreed 180 000 net, so 228 600), Q-3 63 500, Q-4 381 000, Q-5 101 600, Q-6 190 500,
 * Q-7 50 800. Invoices are numbered in the order Jobs are done: PK-2026-001 Q-6 (issued 0,
 * due 8), -002 Q-1 (3, 11), -003 Q-7 (4, 12), -004 Q-2 (10, 18). Nudges and reminder-1 go
 * alone; reminder-2 asks. The commands of day `d` run after its morning run. Every accept and
 * the decline are confirmed by the Approver the day they arrive, as reply Proposals decided with
 * win or lose.
 */
const story: Record<number, (engine: Engine) => Promise<void>> = {
  0: async (e) => {
    await e.sendQuote(quote('Q-1', { customer: people.acs, netAmount: 100000 }));
    await e.sendQuote(quote('Q-2', { customer: people.bodnar, netAmount: 200000 }));
    await e.sendQuote(quote('Q-3', { customer: people.csizmar, netAmount: 50000 }));
    await e.sendQuote(quote('Q-6', { customer: people.feher, netAmount: 150000 }));
    await winByApproval(e, 'Q-6', ACCEPT); // P-1
    await e.completeJob('J-Q-6');
  },
  1: async (e) => {
    await e.sendQuote(quote('Q-4', { customer: people.denes, netAmount: 300000 }));
    await winByApproval(e, 'Q-1', ACCEPT); // P-2
  },
  2: async (e) => {
    await e.sendQuote(quote('Q-7', { customer: people.gal, netAmount: 40000 }));
  },
  3: async (e) => {
    await e.completeJob('J-Q-1');
    await winByApproval(e, 'Q-7', ACCEPT); // P-3
  },
  4: async (e) => {
    await e.sendQuote(quote('Q-5', { customer: people.erdos, netAmount: 80000 }));
    await e.completeJob('J-Q-7');
  },
  6: async (e) => {
    await e.receiveReply('Q-2', COUNTER);
    await e.decide('P-4', { kind: 'reply', verdict: 'win', agreedNetAmount: 180000 });
  },
  7: async (e) => {
    await winByApproval(e, 'Q-5', ACCEPT); // P-5
  },
  8: async (e) => {
    await e.receivePayment('PK-2026-003', 60000); // 9 200 more than the 50 800 owed: P-6
  },
  9: async (e) => {
    await e.receivePayment('PK-2026-002', 127000);
    await e.decide('P-6', { kind: 'overpayment', verdict: 'keep-as-credit' });
  },
  10: async (e) => {
    await e.completeJob('J-Q-2');
  },
  12: async (e) => {
    await loseByApproval(e, 'Q-3', DECLINE); // P-7
  },
  15: async (e) => {
    await e.receivePayment('PK-2026-004', 100000); // 128 600 left
  },
  18: async (e) => {
    await e.receivePayment('PK-2026-001', 90500); // 100 000 left; the waiting reminder-2 P-8 is replaced by P-9
  },
};

const LAST_DAY = 22;

const tally = (count: number, amount: number) => ({ count, amount });

/** The money path at the end of a day, worked by hand from the story. */
const moneyPathAtEndOf: Record<number, MoneyPath> = {
  0: {
    openQuotes: tally(3, 444500), // Q-1, Q-2, Q-3
    jobsInProgress: tally(0, 0), // J-Q-6 is done
    invoicesNotDue: tally(1, 190500), // PK-001
    invoicesOverdue: tally(0, 0),
    paid: tally(0, 0),
  },
  6: {
    openQuotes: tally(3, 546100), // Q-3, Q-4, Q-5
    jobsInProgress: tally(1, 228600), // J-Q-2 at the agreed Amount
    invoicesNotDue: tally(3, 368300), // PK-001, -002, -003
    invoicesOverdue: tally(0, 0),
    paid: tally(0, 0),
  },
  10: {
    openQuotes: tally(2, 444500), // Q-3, Q-4
    jobsInProgress: tally(1, 101600), // J-Q-5
    invoicesNotDue: tally(1, 228600), // PK-004
    invoicesOverdue: tally(1, 190500), // PK-001 since day 9
    paid: tally(2, 187000), // 60 000 with its excess, 127 000
  },
  18: {
    openQuotes: tally(1, 381000), // Q-4; Q-3 lost on day 12
    jobsInProgress: tally(1, 101600),
    invoicesNotDue: tally(1, 128600), // PK-004 on its due day is not yet past it
    invoicesOverdue: tally(1, 100000), // PK-001 after its part Payment
    paid: tally(4, 377500),
  },
  22: {
    openQuotes: tally(1, 381000),
    jobsInProgress: tally(1, 101600),
    invoicesNotDue: tally(0, 0),
    invoicesOverdue: tally(2, 228600), // PK-001 100 000, PK-004 128 600
    paid: tally(4, 377500),
  },
};

const quiet = {
  nudgesSent: 0,
  remindersSent: 0,
  repliesReceived: 0,
  quotesSent: tally(0, 0),
  quotesWon: tally(0, 0),
  quotesLost: 0,
  quotesExpired: 0,
  invoicesIssued: tally(0, 0),
  paymentsReceived: tally(0, 0),
};

/** Briefings worked by hand from the story. */
const briefingOn: Record<number, Briefing> = {
  1: {
    day: 1,
    yesterday: { ...quiet, repliesReceived: 1, quotesSent: tally(4, 635000), quotesWon: tally(1, 190500), invoicesIssued: tally(1, 190500) },
    atStartOfDay: { outstanding: tally(1, 190500), overdue: tally(0, 0), waitingProposals: 0 },
  },
  3: {
    day: 3,
    yesterday: { ...quiet, nudgesSent: 2, quotesSent: tally(1, 50800) }, // Q-2 and Q-3 step one; Q-7 sent
    atStartOfDay: { outstanding: tally(1, 190500), overdue: tally(0, 0), waitingProposals: 0 },
  },
  7: {
    day: 7,
    yesterday: { ...quiet, nudgesSent: 2, repliesReceived: 1, quotesWon: tally(1, 228600) }, // Q-4 step two, Q-5 step one
    atStartOfDay: { outstanding: tally(3, 368300), overdue: tally(0, 0), waitingProposals: 0 },
  },
  9: {
    day: 9,
    yesterday: { ...quiet, paymentsReceived: tally(1, 60000) },
    // PK-003 is paid; PK-001 became overdue this morning; the overpayment P-6 waits.
    atStartOfDay: { outstanding: tally(2, 317500), overdue: tally(1, 190500), waitingProposals: 1 },
  },
  11: {
    day: 11,
    yesterday: { ...quiet, nudgesSent: 1, invoicesIssued: tally(1, 228600) }, // Q-3 step three
    atStartOfDay: { outstanding: tally(2, 419100), overdue: tally(1, 190500), waitingProposals: 0 },
  },
  12: {
    day: 12,
    yesterday: { ...quiet, nudgesSent: 1, remindersSent: 1 }, // Q-4 step three, PK-001 step one
    atStartOfDay: { outstanding: tally(2, 419100), overdue: tally(1, 190500), waitingProposals: 0 },
  },
  13: {
    day: 13,
    yesterday: { ...quiet, repliesReceived: 1, quotesLost: 1 },
    atStartOfDay: { outstanding: tally(2, 419100), overdue: tally(1, 190500), waitingProposals: 0 },
  },
  16: {
    day: 16,
    yesterday: { ...quiet, paymentsReceived: tally(1, 100000) }, // reminder-2 for PK-001 was proposed, not sent
    atStartOfDay: { outstanding: tally(2, 319100), overdue: tally(1, 190500), waitingProposals: 1 },
  },
  19: {
    day: 19,
    yesterday: { ...quiet, paymentsReceived: tally(1, 90500) },
    atStartOfDay: { outstanding: tally(2, 228600), overdue: tally(2, 228600), waitingProposals: 1 },
  },
  22: {
    day: 22,
    yesterday: { ...quiet, remindersSent: 1 }, // PK-004 step one
    // This morning escalated PK-001, withdrawing its waiting reminder-2 P-9: one escalate P-10 waits.
    atStartOfDay: { outstanding: tally(2, 228600), overdue: tally(2, 228600), waitingProposals: 1 },
  },
};

/** Plays the story to LAST_DAY, calling `atEndOf` after each day's commands and `onMorning` after each morning run. */
async function play(s: Setup, hooks: { onMorning?: (day: number) => void; atEndOf?: (day: number) => void } = {}) {
  for (let day = 0; day <= LAST_DAY; day++) {
    if (day > 0) {
      await s.engine.advanceDay();
      hooks.onMorning?.(day);
    }
    await story[day]?.(s.engine);
    hooks.atEndOf?.(day);
  }
}

describe('the money path', () => {
  it('stands where the hand-worked story says at the end of days 0, 6, 10, 18 and 22', async () => {
    const s = storySetup();
    const seen: Record<number, MoneyPath> = {};
    await play(s, {
      atEndOf: (day) => {
        if (day in moneyPathAtEndOf) seen[day] = s.engine.view().moneyPath;
      },
    });

    expect(seen).toEqual(moneyPathAtEndOf);
    expect(s.engine.view().invoices.map((i) => [i.id, i.quoteId, i.status, i.outstandingAmount])).toEqual([
      ['PK-2026-001', 'Q-6', 'part-paid', 100000],
      ['PK-2026-002', 'Q-1', 'paid', 0],
      ['PK-2026-003', 'Q-7', 'paid', 0],
      ['PK-2026-004', 'Q-2', 'part-paid', 128600],
    ]);
  });

  it('a new Ledger has an empty money path', () => {
    const zero = tally(0, 0);
    expect(setup().engine.view().moneyPath).toEqual({ openQuotes: zero, jobsInProgress: zero, invoicesNotDue: zero, invoicesOverdue: zero, paid: zero });
  });
});

describe('totals over a span of days', () => {
  type Totals = ReturnType<Engine['totals']>;
  const plus = (a: Totals, b: Totals): Totals => {
    const sum = (x: { count: number; amount: number }, y: { count: number; amount: number }) => tally(x.count + y.count, x.amount + y.amount);
    return {
      nudgesSent: a.nudgesSent + b.nudgesSent,
      remindersSent: a.remindersSent + b.remindersSent,
      repliesReceived: a.repliesReceived + b.repliesReceived,
      quotesSent: sum(a.quotesSent, b.quotesSent),
      quotesWon: sum(a.quotesWon, b.quotesWon),
      quotesLost: a.quotesLost + b.quotesLost,
      quotesExpired: a.quotesExpired + b.quotesExpired,
      invoicesIssued: sum(a.invoicesIssued, b.invoicesIssued),
      paymentsReceived: sum(a.paymentsReceived, b.paymentsReceived),
    };
  };

  it('for one day, equal what the next morning’s Briefing says about yesterday, on every day of the story', async () => {
    const s = storySetup();
    await play(s);
    for (let day = 0; day < LAST_DAY; day++) {
      expect(s.engine.totals(day, day), `day ${day}`).toEqual(s.engine.briefing(day + 1).yesterday);
    }
    // Hand-worked, independent of the Briefing: day 0 sent four Quotes and won and invoiced Q-6.
    expect(s.engine.totals(0, 0)).toEqual({
      ...quiet,
      repliesReceived: 1,
      quotesSent: tally(4, 635000),
      quotesWon: tally(1, 190500),
      invoicesIssued: tally(1, 190500),
    });
  });

  it('for a span, are the field-wise sum of the two spans it splits into', async () => {
    const s = storySetup();
    await play(s);
    for (const [a, b, c] of [
      [0, 0, 1],
      [0, 5, 22],
      [3, 9, 15],
      [8, 8, 9],
      [10, 17, 22],
    ] as const) {
      expect(s.engine.totals(a, c), `${a}..${c} at ${b}`).toEqual(plus(s.engine.totals(a, b), s.engine.totals(b + 1, c)));
    }
  });

  it('over the whole story, count every Payment the money path counts', async () => {
    const s = storySetup();
    await play(s);
    // Worked by hand: 60 000, 127 000, 100 000 and 90 500.
    expect(s.engine.totals(0, LAST_DAY).paymentsReceived).toEqual(tally(4, 377500));
    expect(s.engine.totals(0, LAST_DAY).paymentsReceived).toEqual(s.engine.view().moneyPath.paid);
  });

  it('include the current Demo day as recorded so far', async () => {
    const { engine } = setup();
    await advanceTo(engine, 2);
    await engine.sendQuote(quote('Q-1', { netAmount: 100000 }));
    expect(engine.totals(2, 2).quotesSent).toEqual(tally(1, 127000));
  });

  it.each([
    ['reversed', 3, 2],
    ['starting before the Ledger opened', -4, 0],
    ['ending after the current Demo day', 0, 4],
    ['not of whole days', 0.5, 2],
    ['ending on a fraction of a day', 0, 2.5],
  ])('refuses a span %s', async (_label, from, to) => {
    const { engine } = setup({ firstDay: -3 });
    await advanceTo(engine, 3);

    expect(() => engine.totals(from, to)).toThrow(/span/);
  });

  it('accept the Ledger’s whole life, from its first day to the current one', async () => {
    const { engine } = setup({ firstDay: -3 });
    await advanceTo(engine, 3);
    expect(engine.totals(-3, 3)).toEqual(quiet);
  });
});

describe('the Briefing', () => {
  it('for the story, matches the hand-worked Briefings on days 1, 3, 7, 9, 11, 12, 13, 16, 19 and 22', async () => {
    const s = storySetup();
    const seen: Record<number, Briefing> = {};
    await play(s, {
      onMorning: (day) => {
        if (day in briefingOn) seen[day] = s.engine.briefing(day);
      },
    });

    expect(seen).toEqual(briefingOn);
  });

  it('asked again at the end of the story, every Briefing is deep-equal to the one asked on its own morning and at the end of its own day', async () => {
    const s = storySetup();
    const onItsMorning: Record<number, Briefing> = {};
    const atItsEnd: Record<number, Briefing> = {};
    await play(s, {
      onMorning: (day) => {
        onItsMorning[day] = s.engine.briefing(day);
      },
      atEndOf: (day) => {
        if (day > 0) atItsEnd[day] = s.engine.briefing(day);
      },
    });

    for (let day = 1; day <= LAST_DAY; day++) {
      expect(s.engine.briefing(day), `day ${day}`).toEqual(onItsMorning[day]);
      expect(atItsEnd[day], `day ${day}`).toEqual(onItsMorning[day]);
    }
  });

  it('the Payments of all the Briefings add up to what the money path says was paid', async () => {
    const s = storySetup();
    await play(s);

    let count = 0;
    let amount = 0;
    for (let day = 1; day <= LAST_DAY; day++) {
      count += s.engine.briefing(day).yesterday.paymentsReceived.count;
      amount += s.engine.briefing(day).yesterday.paymentsReceived.amount;
    }
    expect({ count, amount }).toEqual(s.engine.view().moneyPath.paid);
    expect(amount).toBe(377500);
  });

  it('a rebuilt engine, from the Ledger alone, has the same view and the same Briefings at every stage of the story', async () => {
    const s = storySetup();
    const check = (day: number) => {
      const again = rebuilt(s);
      expect(again.view(), `day ${day}`).toEqual(s.engine.view());
      for (let d = 1; d <= day; d++) expect(again.briefing(d), `day ${day}, Briefing ${d}`).toEqual(s.engine.briefing(d));
    };
    await play(s, { onMorning: check, atEndOf: check });
  });

  it('a Quote recorded late with sentOn in the past counts in quotesSent on its sentOn day', async () => {
    const { engine } = setup();
    await advanceTo(engine, 5);
    await engine.sendQuote(quote('Q-1', { sentOn: 2, netAmount: 100000 }));
    await engine.sendQuote(quote('Q-2', { sentOn: 4, netAmount: 50000 }));

    expect(engine.briefing(3).yesterday.quotesSent).toEqual(tally(1, 127000));
    expect(engine.briefing(5).yesterday.quotesSent).toEqual(tally(1, 63500));
    expect(engine.briefing(4).yesterday.quotesSent).toEqual(tally(0, 0));
    // The state at the start of a day is what was recorded by then: a Quote recorded on day 5
    // was not on the Approver's mind on the morning of day 3.
    expect(engine.briefing(3).atStartOfDay).toEqual({ outstanding: tally(0, 0), overdue: tally(0, 0), waitingProposals: 0 });
  });

  it('atStartOfDay counts the morning run of the day but none of that day’s Replies, Payments or Decisions', async () => {
    const s = setup({ model: storyModel, invoicing: recordingInvoicing() });
    const { engine } = s;
    await engine.sendQuote(quote('Q-1', { netAmount: 100000 }));
    await winByApproval(engine, 'Q-1', ACCEPT); // P-1
    await engine.completeJob('J-Q-1');
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@pelda.example' }) }));
    await advanceTo(engine, 2);
    // The morning run of day 2 proposed Q-2's first Nudge.
    const morning = engine.briefing(2);
    expect(morning.atStartOfDay).toEqual({ outstanding: tally(1, 127000), overdue: tally(0, 0), waitingProposals: 1 });

    await engine.receivePayment('PK-2026-001', 127000);
    await engine.decide('P-2', { kind: 'send', verdict: 'reject' });
    await engine.receiveReply('Q-2', COUNTER);
    await engine.sendQuote(quote('Q-3', { customer: customer({ id: 'C-3', email: 'c@pelda.example' }) }));
    expect(engine.briefing(2)).toEqual(morning);
  });

  it('an accept waiting for the Approver is an open Quote and a waiting Proposal, not a win, until the Approver wins it', async () => {
    const { engine } = setup({ model: storyModel, invoicing: recordingInvoicing() });
    await engine.sendQuote(quote('Q-1', { netAmount: 100000 }));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', ACCEPT);
    await advanceTo(engine, 2);

    expect(engine.briefing(2)).toEqual({
      day: 2,
      yesterday: { ...quiet, repliesReceived: 1 },
      atStartOfDay: { outstanding: tally(0, 0), overdue: tally(0, 0), waitingProposals: 1 },
    });
    expect(engine.view().moneyPath).toMatchObject({ openQuotes: tally(1, 127000), jobsInProgress: tally(0, 0) });

    await engine.decide('P-1', { kind: 'reply', verdict: 'win' });
    await advanceTo(engine, 3);
    expect(engine.briefing(3).yesterday).toEqual({ ...quiet, quotesWon: tally(1, 127000) });
    expect(engine.briefing(3).atStartOfDay.waitingProposals).toBe(0);
    expect(engine.view().moneyPath).toMatchObject({ openQuotes: tally(0, 0), jobsInProgress: tally(1, 127000) });
  });

  it.each([
    ['later than the current Demo day', 4],
    ['the Ledger first day, which has no morning', -3],
    ['before the Ledger first day', -10],
    ['not a whole day', 1.5],
  ])('refuses a day %s', async (_label, day) => {
    const { engine } = setup({ firstDay: -3 });
    await advanceTo(engine, 3);

    expect(() => engine.briefing(day)).toThrow(/Briefing/);
  });

  it('works for the first morning after the Ledger opened and for the current Demo day', async () => {
    const { engine } = setup({ firstDay: -3 });
    await advanceTo(engine, 3);

    expect(engine.briefing(-2).day).toBe(-2);
    expect(engine.briefing(3).day).toBe(3);
  });
});
