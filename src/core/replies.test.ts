import { describe, expect, it } from 'vitest';
import type { Decision, Engine, QuoteStatus, ReplyKind, ReplyVerdict } from './index';
import { advanceTo, allNudgesAlone, customer, failingModel, quote, readingModel, readsAs, rebuilt, setup } from './test-fakes';

describe('the Reading port', () => {
  it('a Model whose read throws gives an unclear Reading, a reply Proposal, and an Entry saying the Model failed', async () => {
    const { engine } = setup({ model: failingModel() });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Elfogadom.');

    expect(engine.view().quotes[0]?.status).toBe('open');
    expect(engine.view().proposals).toEqual([
      expect.objectContaining({ kind: 'reply', quoteId: 'Q-1', reading: { kind: 'unclear', asks: '' }, status: 'waiting' }),
    ]);
    expect(engine.ledger().find((e) => e.type === 'reading-failed')).toMatchObject({ quoteId: 'Q-1', day: 0 });
  });

  it.each([
    ['an unknown kind', { kind: 'yes', asks: '' }],
    ['a kind in the wrong case', { kind: 'Accept', asks: '' }],
    ['asks that is not a string', { kind: 'accept', asks: 42 }],
    ['no asks at all', { kind: 'accept' }],
    ['null', null],
    ['a bare string', 'accept'],
  ])('a Model that returns %s gives an unclear Reading with empty asks and a Proposal', async (_label, garbage) => {
    const { engine } = setup({ model: readingModel(() => garbage) });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Elfogadom.');

    expect(engine.view().quotes[0]?.status).toBe('open');
    expect(engine.view().jobs).toEqual([]);
    expect(engine.view().proposals).toEqual([
      expect.objectContaining({ kind: 'reply', reading: { kind: 'unclear', asks: '' } }),
    ]);
    expect(engine.ledger().map((e) => e.type)).toContain('reading-failed');
  });

  it('keeps only kind and asks from a Reading, and cuts asks to 300 characters', async () => {
    const longAsks = 'á'.repeat(299) + 'xyz';
    const { engine } = setup({ model: readingModel(() => ({ kind: 'question', asks: longAsks, discount: 10 })) });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');

    const proposal = engine.view().proposals[0];
    if (proposal?.kind !== 'reply') throw new Error('expected a reply Proposal');
    expect(proposal.reading).toEqual({ kind: 'question', asks: 'á'.repeat(299) + 'x' });
    expect(engine.ledger().map((e) => e.type)).not.toContain('reading-failed');
  });

  it('asks the Model with the Reply text, the Quote title and the language', async () => {
    const inputs: unknown[] = [];
    const model = readingModel((input) => {
      inputs.push(input);
      return { kind: 'question', asks: '' };
    });
    const { engine } = setup({ model, language: 'en' });
    await engine.sendQuote(quote('Q-1', { title: 'Hőszivattyú beépítése' }));
    await engine.receiveReply('Q-1', 'Mikor tudnak jönni?');

    expect(inputs).toEqual([{ replyText: 'Mikor tudnak jönni?', quoteTitle: 'Hőszivattyú beépítése', language: 'en' }]);
  });
});

describe('receiveReply', () => {
  it('refuses a Reply about an unknown Quote, and records nothing', async () => {
    const { engine } = setup({ model: readsAs('accept') });
    await engine.sendQuote(quote('Q-1'));
    const before = engine.ledger();

    await expect(engine.receiveReply('Q-9', 'Elfogadom.')).rejects.toThrow(/no Quote Q-9/);
    expect(engine.ledger()).toEqual(before);
  });

  it.each(['', '   '])('refuses an empty Reply text (%j), and records nothing', async (text) => {
    const { engine } = setup({ model: readsAs('accept') });
    await engine.sendQuote(quote('Q-1'));
    const before = engine.ledger();

    await expect(engine.receiveReply('Q-1', text)).rejects.toThrow(/empty/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().quotes[0]?.status).toBe('open');
  });

  it('stores the Reply and its Reading, and each Quote lists its Replies in the view', async () => {
    const { engine } = setup({ model: readsAs('question', 'Mikor tudnak jönni?') });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 3);
    await engine.receiveReply('Q-1', 'Jövő héten mikor tudnának jönni?');

    expect(engine.view().quotes[0]?.replies).toEqual([
      { day: 3, text: 'Jövő héten mikor tudnának jönni?', reading: { kind: 'question', asks: 'Mikor tudnak jönni?' } },
    ]);
    expect(engine.ledger().find((e) => e.type === 'reply-received')).toMatchObject({
      day: 3,
      quoteId: 'Q-1',
      text: 'Jövő héten mikor tudnának jönni?',
      reading: { kind: 'question', asks: 'Mikor tudnak jönni?' },
    });
  });
});

describe('a Reply stops the Cadence', () => {
  it.each(['accept', 'decline', 'question', 'counter', 'unclear'] as const)(
    'after a %s Reply no Nudge is sent or proposed for that Quote, through day 35',
    async (kind) => {
      const { engine, mail } = setup({ model: readsAs(kind), alone: allNudgesAlone });
      await engine.sendQuote(quote('Q-1'));
      await advanceTo(engine, 1);
      await engine.receiveReply('Q-1', 'Kérdésem lenne.');
      await advanceTo(engine, 35);

      expect(mail.sent).toEqual([]);
      expect(engine.view().proposals.map((p) => p.kind)).toEqual(['reply']);
      expect(engine.view().quotes[0]?.nudgesSent).toEqual([]);
    },
  );

  it('no Nudge is sent or proposed after keep-open either, through day 35', async () => {
    const { engine, mail } = setup({ model: readsAs('question'), alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    await engine.decide('P-1', { kind: 'reply', verdict: 'keep-open' });
    await advanceTo(engine, 35);

    expect(mail.sent).toEqual([]);
    expect(engine.view().proposals.map((p) => [p.kind, p.status])).toEqual([['reply', 'decided']]);
  });

  it('a waiting send Proposal is withdrawn when a Reply arrives; approving it afterwards is an error and sends nothing', async () => {
    const { engine, mail } = setup({ model: readsAs('question') });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    expect(engine.view().proposals.map((p) => [p.id, p.kind, p.status])).toEqual([['P-1', 'send', 'waiting']]);

    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    expect(engine.view().proposals.map((p) => [p.id, p.kind, p.status])).toEqual([
      ['P-1', 'send', 'withdrawn'],
      ['P-2', 'reply', 'waiting'],
    ]);
    expect(engine.ledger().find((e) => e.type === 'proposal-withdrawn')).toMatchObject({
      proposalId: 'P-1',
      reason: 'reply-received',
    });

    await expect(engine.decide('P-1', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/withdrawn/);
    expect(mail.sent).toEqual([]);
  });

  it('a Reply withdraws only the send Proposals about its own Quote', async () => {
    const { engine } = setup({ model: readsAs('decline') });
    await engine.sendQuote(quote('Q-1'));
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@example.hu' }) }));
    await advanceTo(engine, 2);
    await engine.receiveReply('Q-2', 'Nem kérjük.');

    const sends = engine.view().proposals.filter((p) => p.kind === 'send');
    expect(sends.map((p) => [p.about, p.status])).toEqual([
      ['Q-1', 'waiting'],
      ['Q-2', 'withdrawn'],
    ]);
  });
});

describe('reply Decisions on an open Quote', () => {
  /** A Quote with one waiting reply Proposal, P-1, read as `kind`. */
  async function waitingReply(kind: 'question' | 'counter' | 'unclear' = 'question', netAmount = 100000) {
    const replies: ReplyKind[] = [kind];
    const model = readingModel(() => ({ kind: replies.shift() ?? 'accept', asks: '' }));
    const s = setup({ model });
    await s.engine.sendQuote(quote('Q-1', { netAmount }));
    await advanceTo(s.engine, 1);
    await s.engine.receiveReply('Q-1', 'Igen, de pénteken.');
    return { ...s, next: (k: ReplyKind) => replies.push(k) };
  }

  it('keep-open leaves the Quote open and closes the Proposal', async () => {
    const { engine } = await waitingReply();
    await engine.decide('P-1', { kind: 'reply', verdict: 'keep-open' });

    expect(engine.view().quotes[0]?.status).toBe('open');
    expect(engine.view().proposals[0]?.status).toBe('decided');
    expect(engine.view().jobs).toEqual([]);
  });

  it('lose loses the Quote', async () => {
    const { engine } = await waitingReply('counter');
    await engine.decide('P-1', { kind: 'reply', verdict: 'lose' });

    expect(engine.view().quotes[0]?.status).toBe('lost');
    expect(engine.view().jobs).toEqual([]);
  });

  it('win without an Amount wins the Quote at its own Amounts and creates a Job', async () => {
    const { engine } = await waitingReply('counter', 1050);
    await engine.decide('P-1', { kind: 'reply', verdict: 'win' });

    expect(engine.view().quotes[0]).toMatchObject({ status: 'won', netAmount: 1050, vatAmount: 284, grossAmount: 1334 });
    expect(engine.view().jobs).toEqual([{ id: 'J-Q-1', quoteId: 'Q-1', status: 'open' }]);
    expect(engine.ledger().find((e) => e.type === 'quote-won')).toMatchObject({
      netAmount: 1050,
      vatAmount: 284,
      grossAmount: 1334,
    });
  });

  it.each([
    // Worked by hand at 27%: VAT 283.5 rounds up, 270.27 rounds down, 27 000 is exact.
    [1050, 284, 1334],
    [1001, 270, 1271],
    [100000, 27000, 127000],
  ])('win with agreedNetAmount %i sets net, VAT %i and gross %i together', async (agreed, vat, gross) => {
    const { engine } = await waitingReply('counter', 150000);
    await engine.decide('P-1', { kind: 'reply', verdict: 'win', agreedNetAmount: agreed });

    expect(engine.view().quotes[0]).toMatchObject({ status: 'won', netAmount: agreed, vatAmount: vat, grossAmount: gross });
    expect(engine.ledger().find((e) => e.type === 'quote-won')).toMatchObject({
      netAmount: agreed,
      vatAmount: vat,
      grossAmount: gross,
    });
    // The Quote as sent is history and stays as it was.
    expect(engine.ledger().find((e) => e.type === 'quote-sent')).toMatchObject({ netAmount: 150000 });
  });

  it.each(['lose', 'keep-open'] as const)('agreedNetAmount with %s is refused, and nothing is recorded', async (verdict) => {
    const { engine } = await waitingReply('counter');
    const before = engine.ledger();

    await expect(engine.decide('P-1', { kind: 'reply', verdict, agreedNetAmount: 90000 })).rejects.toThrow(/agreedNetAmount/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().proposals[0]?.status).toBe('waiting');
  });

  it.each([0, -5000, 90000.5, Number.NaN])('an agreedNetAmount of %d is refused, and nothing is recorded', async (agreedNetAmount) => {
    const { engine } = await waitingReply('counter');
    const before = engine.ledger();

    await expect(engine.decide('P-1', { kind: 'reply', verdict: 'win', agreedNetAmount })).rejects.toThrow(/whole number of forints/);
    expect(engine.ledger()).toEqual(before);
    expect(engine.view().quotes[0]).toMatchObject({ status: 'open', netAmount: 100000 });
  });

  it('a second Reply after keep-open: an accept then raises its own Proposal, and win wins the Quote', async () => {
    const { engine, next } = await waitingReply('question');
    await engine.decide('P-1', { kind: 'reply', verdict: 'keep-open' });
    await advanceTo(engine, 4);
    next('accept');
    await engine.receiveReply('Q-1', 'Rendben, kérjük a munkát.');

    expect(engine.view().quotes[0]?.status).toBe('open');
    expect(engine.view().proposals.map((p) => [p.id, p.kind, p.status])).toEqual([
      ['P-1', 'reply', 'decided'],
      ['P-2', 'reply', 'waiting'],
    ]);
    await engine.decide('P-2', { kind: 'reply', verdict: 'win' });

    const view = engine.view();
    expect(view.quotes[0]?.status).toBe('won');
    expect(view.quotes[0]?.replies.map((r) => [r.day, r.reading.kind])).toEqual([
      [1, 'question'],
      [4, 'accept'],
    ]);
    expect(view.jobs).toEqual([{ id: 'J-Q-1', quoteId: 'Q-1', status: 'open' }]);
  });
});

describe('Replies survive a rebuild', () => {
  it('a rebuilt engine, given no alone and no firstDay, has the same view at every stage', async () => {
    const readings: unknown[] = [
      { kind: 'question', asks: 'Mikor?' }, // Q-1
      'garbage', // Q-2: the Model fails, read as unclear
      { kind: 'accept', asks: '' }, // Q-1 again, after keep-open
      { kind: 'counter', asks: 'Kedvezmény?' }, // Q-2 again
      { kind: 'decline', asks: '' }, // Q-3
      { kind: 'accept', asks: '' }, // Q-4, after it expired
    ];
    const s = setup({ model: readingModel(() => readings.shift()), firstDay: -10, alone: allNudgesAlone });
    const { engine } = s;
    const check = () => expect(rebuilt(s).view()).toEqual(engine.view());
    check();

    for (const id of ['Q-1', 'Q-2', 'Q-3']) {
      await engine.sendQuote(quote(id, { netAmount: 1050, customer: customer({ id: `C-${id}`, email: `${id}@example.hu` }) }));
    }
    await engine.sendQuote(quote('Q-4', { sentOn: -40, customer: customer({ id: 'C-4', email: 'q4@example.hu' }) }));
    check();
    await advanceTo(engine, -7);
    check();

    await engine.receiveReply('Q-1', 'Mikor tudnak jönni?');
    check();
    await engine.receiveReply('Q-2', 'Hmm.');
    check();
    await engine.decide(waitingReplyFor(engine, 'Q-1'), { kind: 'reply', verdict: 'keep-open' });
    check();
    await engine.receiveReply('Q-1', 'Rendben, jöhetnek.');
    check();
    await engine.decide(waitingReplyFor(engine, 'Q-1'), { kind: 'reply', verdict: 'win' });
    check();
    await engine.receiveReply('Q-2', 'Kaphatnánk kedvezményt?');
    check();
    await engine.decide(waitingReplyFor(engine, 'Q-2'), { kind: 'reply', verdict: 'win', agreedNetAmount: 1001 });
    check();
    await engine.receiveReply('Q-3', 'Nem kérjük.');
    check();
    await engine.decide(waitingReplyFor(engine, 'Q-3'), { kind: 'reply', verdict: 'lose' });
    check();
    await engine.receiveReply('Q-4', 'Elfogadjuk, ha még áll.');
    check();
    await engine.decide(waitingReplyFor(engine, 'Q-4'), { kind: 'reply', verdict: 'win' });
    check();
    await advanceTo(engine, 30);
    check();

    expect(engine.view().quotes.map((q) => [q.id, q.status, q.grossAmount])).toEqual([
      ['Q-1', 'won', 1334],
      ['Q-2', 'won', 1271],
      ['Q-3', 'lost', 1334],
      ['Q-4', 'won', 127000],
    ]);
    expect(engine.view().jobs.map((j) => j.id)).toEqual(['J-Q-1', 'J-Q-2', 'J-Q-4']);
    expect(rebuilt(s).ledger()).toEqual(engine.ledger());
  });
});

function waitingReplyFor(engine: Engine, quoteId: string): string {
  const found = engine.view().proposals.find((p) => p.kind === 'reply' && p.quoteId === quoteId && p.status === 'waiting');
  if (!found) throw new Error(`no waiting reply Proposal about ${quoteId}`);
  return found.id;
}

function waitingReplyId(engine: Engine): string {
  const waiting = engine.view().proposals.filter((p) => p.kind === 'reply' && p.status === 'waiting');
  if (waiting.length !== 1 || !waiting[0]) throw new Error(`expected one waiting reply Proposal, found ${waiting.length}`);
  return waiting[0].id;
}

describe('stale reply Proposals', () => {
  function withdrawals(engine: Engine) {
    return engine.ledger().flatMap((e) => (e.type === 'proposal-withdrawn' ? [[e.proposalId, e.reason]] : []));
  }

  it.each(['question', 'accept', 'decline'] as const)('a later Reply read as %s withdraws the waiting reply Proposal about the same Quote', async (kind) => {
    const readings: ReplyKind[] = ['question', kind];
    const { engine } = setup({ model: readingModel(() => ({ kind: readings.shift(), asks: '' })) });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    await engine.receiveReply('Q-1', 'Még egy dolog.');

    expect(withdrawals(engine)).toEqual([['P-1', 'later-reply']]);
    // Whatever the later Reply is read as, it waits for the Approver in the earlier one's place.
    expect(engine.view().quotes[0]?.status).toBe('open');
    expect(engine.view().proposals.filter((p) => p.status === 'waiting').map((p) => p.id)).toEqual(['P-2']);
    await expect(engine.decide('P-1', { kind: 'reply', verdict: 'win' })).rejects.toThrow(/withdrawn/);
  });

  it('a later Reply about a closed Quote also replaces the earlier reply Proposal', async () => {
    const readings: ReplyKind[] = ['decline', 'question', 'accept'];
    const { engine } = setup({ model: readingModel(() => ({ kind: readings.shift(), asks: '' })) });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Nem kérjük.');
    await engine.decide('P-1', { kind: 'reply', verdict: 'lose' });
    await engine.receiveReply('Q-1', 'Mégis, mennyi lenne?');
    await engine.receiveReply('Q-1', 'Rendben, kérjük.');

    expect(withdrawals(engine)).toEqual([['P-2', 'later-reply']]);
    expect(engine.view().proposals.map((p) => [p.id, p.status])).toEqual([
      ['P-1', 'decided'],
      ['P-2', 'withdrawn'],
      ['P-3', 'waiting'],
    ]);
  });

  it('a waiting reply Proposal survives its Quote expiring and can still be decided, while its send Proposals go', async () => {
    const { engine } = setup({ model: readsAs('question'), rules: { nudgeDays: [2, 5, 29] } });
    await engine.sendQuote(quote('Q-1'));
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@example.hu' }) }));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    await advanceTo(engine, 29);
    const stepThree = engine.view().proposals.find((p) => p.kind === 'send' && p.about === 'Q-2' && p.step === 3)!;
    expect(stepThree.status).toBe('waiting');
    await advanceTo(engine, 30);

    expect(engine.view().quotes.map((q) => q.status)).toEqual(['expired', 'expired']);
    expect(engine.view().proposals.find((p) => p.id === 'P-1')?.status).toBe('waiting');
    expect(withdrawals(engine)).toEqual([
      ['P-2', 'later-step-due'],
      ['P-3', 'later-step-due'],
      [stepThree.id, 'quote-closed'],
    ]);

    await engine.decide('P-1', { kind: 'reply', verdict: 'win' });
    expect(engine.view().quotes[0]?.status).toBe('won');
    expect(engine.view().jobs).toEqual([{ id: 'J-Q-1', quoteId: 'Q-1', status: 'open' }]);
  });

  it('a Quote that expires while its reply Proposal waits gets the expired verdicts, in the view and in decide', async () => {
    const { engine } = setup({ model: readsAs('question') });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    expect(verdictsOf(engine, 'P-1')).toEqual(['win', 'lose', 'keep-open']);
    await advanceTo(engine, 30);

    expect(engine.view().quotes[0]?.status).toBe('expired');
    expect(verdictsOf(engine, 'P-1')).toEqual(['win', 'noted']);
    const before = engine.ledger();
    await expect(engine.decide('P-1', { kind: 'reply', verdict: 'keep-open' })).rejects.toThrow(/expired/);
    expect(engine.ledger()).toEqual(before);
    await engine.decide('P-1', { kind: 'reply', verdict: 'noted' });

    expect(engine.view().quotes[0]?.status).toBe('expired');
    expect(engine.view().proposals[0]?.status).toBe('decided');
  });

  it('a reply Proposal about another Quote is left alone', async () => {
    const { engine } = setup({ model: readsAs('question') });
    await engine.sendQuote(quote('Q-1'));
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@example.hu' }) }));
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    await engine.receiveReply('Q-2', 'Nekem is.');

    expect(engine.view().proposals.map((p) => [p.id, p.status])).toEqual([
      ['P-1', 'waiting'],
      ['P-2', 'waiting'],
    ]);
  });
});

/** The verdicts the view offers on reply Proposal `proposalId`. */
function verdictsOf(engine: Engine, proposalId: string): readonly ReplyVerdict[] {
  const proposal = engine.view().proposals.find((p) => p.id === proposalId);
  if (proposal?.kind !== 'reply') throw new Error(`no reply Proposal ${proposalId}`);
  return proposal.verdicts;
}

/** Brings Q-1 (net 1 050) to `status`, then lets the next Reply be read as `kind`. */
async function quoteThatIs(status: QuoteStatus, kind: ReplyKind) {
  const readings: ReplyKind[] = status === 'won' ? ['accept'] : status === 'lost' ? ['decline'] : [];
  readings.push(kind);
  const s = setup({ model: readingModel(() => ({ kind: readings.shift(), asks: '' })) });
  await s.engine.sendQuote(quote('Q-1', { netAmount: 1050 }));
  if (status === 'expired') await advanceTo(s.engine, 30);
  if (status === 'won' || status === 'lost') {
    await s.engine.receiveReply('Q-1', 'Első válasz.');
    // No Reading closes a Quote by itself: the Approver's Decision does.
    await s.engine.decide(waitingReplyId(s.engine), { kind: 'reply', verdict: status === 'won' ? 'win' : 'lose' });
  }
  expect(s.engine.view().quotes[0]?.status).toBe(status);
  return s;
}

describe('a Reply about a Quote that is no longer open', () => {
  const KINDS: readonly ReplyKind[] = ['accept', 'decline', 'question', 'counter', 'unclear'];

  for (const status of ['won', 'lost', 'expired'] as const) {
    it.each(KINDS)(`a Reply read as %s about a ${status} Quote raises a reply Proposal and changes nothing else`, async (kind) => {
      const { engine } = await quoteThatIs(status, kind);
      const jobsBefore = engine.view().jobs;
      await engine.receiveReply('Q-1', 'Még egy üzenet.');

      const view = engine.view();
      expect(view.quotes[0]).toMatchObject({ status, netAmount: 1050, grossAmount: 1334 });
      expect(view.jobs).toEqual(jobsBefore);
      expect(view.proposals.filter((p) => p.status === 'waiting')).toEqual([
        expect.objectContaining({ kind: 'reply', quoteId: 'Q-1', replyText: 'Még egy üzenet.', reading: { kind, asks: '' } }),
      ]);
      expect(view.quotes[0]?.replies.at(-1)).toMatchObject({ text: 'Még egy üzenet.' });
    });
  }

  it('win on an expired Quote wins it and creates a Job', async () => {
    const { engine } = await quoteThatIs('expired', 'accept');
    await engine.receiveReply('Q-1', 'Bocsánat a késésért, elfogadjuk.');
    await engine.decide(waitingReplyId(engine), { kind: 'reply', verdict: 'win' });

    expect(engine.view().quotes[0]).toMatchObject({ status: 'won', netAmount: 1050 });
    expect(engine.view().jobs).toEqual([{ id: 'J-Q-1', quoteId: 'Q-1', status: 'open' }]);
  });

  it('win with an agreed net Amount on an expired Quote wins it at that Amount', async () => {
    const { engine } = await quoteThatIs('expired', 'counter');
    await engine.receiveReply('Q-1', 'Még érvényes az ajánlat kisebb áron?');
    await engine.decide(waitingReplyId(engine), { kind: 'reply', verdict: 'win', agreedNetAmount: 1001 });

    expect(engine.view().quotes[0]).toMatchObject({ status: 'won', netAmount: 1001, vatAmount: 270, grossAmount: 1271 });
  });
});

describe('the verdicts decide accepts on a reply Proposal, by its Quote’s status when decide runs', () => {
  // The table in docs/core-interface.md, "Replies", written out here rather than read from the core.
  const ACCEPTED: Record<QuoteStatus, readonly ReplyVerdict[]> = {
    open: ['win', 'lose', 'keep-open'],
    expired: ['win', 'noted'],
    won: ['noted'],
    lost: ['noted'],
  };
  const VERDICTS: readonly ReplyVerdict[] = ['win', 'lose', 'keep-open', 'noted'];

  for (const status of ['open', 'expired', 'won', 'lost'] as const) {
    it(`the view offers exactly ${ACCEPTED[status].join(', ')} on a waiting reply Proposal about a ${status} Quote`, async () => {
      const { engine } = await quoteThatIs(status, 'question');
      await engine.receiveReply('Q-1', 'Kérdésem lenne.');

      expect(verdictsOf(engine, waitingReplyId(engine))).toEqual(ACCEPTED[status]);
    });

    const refused = VERDICTS.filter((verdict) => !ACCEPTED[status].includes(verdict));
    it.each(refused)(`decide refuses %s on a ${status} Quote: it throws, records nothing, and the Proposal keeps waiting`, async (verdict) => {
      const { engine } = await quoteThatIs(status, 'question');
      await engine.receiveReply('Q-1', 'Kérdésem lenne.');
      const id = waitingReplyId(engine);
      const before = engine.ledger();
      // A win that cannot take effect is refused with or without an agreed net Amount.
      const attempts: Decision[] = [{ kind: 'reply', verdict }];
      if (verdict === 'win') attempts.push({ kind: 'reply', verdict, agreedNetAmount: 900 });

      for (const attempt of attempts) await expect(engine.decide(id, attempt)).rejects.toThrow(status);
      expect(engine.ledger()).toEqual(before);
      expect(engine.view().proposals.find((p) => p.id === id)).toMatchObject({ status: 'waiting', verdicts: ACCEPTED[status] });
    });
  }

  it.each(['expired', 'won', 'lost'] as const)('noted on a %s Quote records the Decision and nothing else: no Quote, Job or Amount changes', async (status) => {
    const { engine } = await quoteThatIs(status, 'accept');
    await engine.receiveReply('Q-1', 'Még egyszer: elfogadom.');
    const before = engine.view();
    const entriesBefore = engine.ledger().length;
    const id = waitingReplyId(engine);
    await engine.decide(id, { kind: 'reply', verdict: 'noted' });

    const after = engine.view();
    expect(after.quotes).toEqual(before.quotes);
    expect(after.jobs).toEqual(before.jobs);
    expect(after.invoices).toEqual(before.invoices);
    expect(after.moneyPath).toEqual(before.moneyPath);
    expect(engine.ledger().slice(entriesBefore)).toEqual([
      expect.objectContaining({ type: 'proposal-decided', proposalId: id, decision: { kind: 'reply', verdict: 'noted' } }),
    ]);
  });

  it.each([
    ['decline', 'expired', ['win', 'noted']],
    ['decline', 'lost', ['noted']],
    ['accept', 'expired', ['win', 'noted']],
  ] as const)('a Reply read as %s about a %s Quote is offered %j: the verdict its Reading points to leads only where it is offered', async (kind, status, offered) => {
    const { engine } = await quoteThatIs(status, kind);
    await engine.receiveReply('Q-1', 'Még egy üzenet.');

    expect(verdictsOf(engine, waitingReplyId(engine))).toEqual(offered);
  });

  it('a reply Proposal that is decided or withdrawn offers no verdict', async () => {
    const { engine } = setup({ model: readsAs('question') });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Kérdésem lenne.');
    await engine.decide('P-1', { kind: 'reply', verdict: 'keep-open' });
    await engine.receiveReply('Q-1', 'Még egy kérdés.');
    await engine.receiveReply('Q-1', 'És még egy.');

    expect(engine.view().proposals.map((p) => [p.id, p.status, p.kind === 'reply' ? p.verdicts : undefined])).toEqual([
      ['P-1', 'decided', []],
      ['P-2', 'withdrawn', []],
      ['P-3', 'waiting', ['win', 'lose', 'keep-open']],
    ]);
  });
});

describe('a Reply on an open Quote', () => {
  // Owner, 2026-11-27: the first real model run read 2 of 84 non-accept Replies as accept,
  // so a Reading of accept is a claim the Approver confirms, never a win by itself.
  it('accept raises a reply Proposal and leaves the Quote open, with no Job', async () => {
    const { engine } = setup({ model: readsAs('accept', 'Megrendeli a munkát.') });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Rendben, elfogadom az ajánlatot.');

    const view = engine.view();
    expect(view.quotes[0]?.status).toBe('open');
    expect(view.jobs).toEqual([]);
    expect(view.proposals).toEqual([
      {
        id: 'P-1',
        kind: 'reply',
        quoteId: 'Q-1',
        replyText: 'Rendben, elfogadom az ajánlatot.',
        reading: { kind: 'accept', asks: 'Megrendeli a munkát.' },
        raisedOn: 1,
        status: 'waiting',
        verdicts: ['win', 'lose', 'keep-open'],
      },
    ]);
    expect(engine.ledger().map((e) => e.type)).not.toContain('quote-won');
  });

  it('an accept is won only by the Approver’s win, at the Quote’s own Amounts, and creates the Job then', async () => {
    const { engine } = setup({ model: readsAs('accept') });
    await engine.sendQuote(quote('Q-1', { netAmount: 1050 }));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Rendben, elfogadom az ajánlatot.');
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'reply', verdict: 'win' });

    expect(engine.view().quotes[0]).toMatchObject({ status: 'won', netAmount: 1050, vatAmount: 284, grossAmount: 1334 });
    expect(engine.view().jobs).toEqual([{ id: 'J-Q-1', quoteId: 'Q-1', status: 'open' }]);
    expect(engine.ledger().find((e) => e.type === 'quote-won')).toMatchObject({ day: 2, quoteId: 'Q-1' });
  });

  it.each(['lose', 'keep-open'] as const)('an accept the Approver answers with %s is not won', async (verdict) => {
    const { engine } = setup({ model: readsAs('accept') });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Rendben.');
    await engine.decide('P-1', { kind: 'reply', verdict });

    expect(engine.view().quotes[0]?.status).toBe(verdict === 'lose' ? 'lost' : 'open');
    expect(engine.view().jobs).toEqual([]);
  });

  // Owner, 2026-11-29 (ADR 0005): the second real model run read a counter as decline, so a
  // Reading of decline is a claim the Approver confirms too, never a loss by itself.
  it('decline raises a reply Proposal that offers lose first, and leaves the Quote open', async () => {
    const { engine } = setup({ model: readsAs('decline', 'Nem kéri a munkát.') });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Köszönöm, de mást választottunk.');

    const view = engine.view();
    expect(view.quotes[0]?.status).toBe('open');
    expect(view.proposals).toEqual([
      {
        id: 'P-1',
        kind: 'reply',
        quoteId: 'Q-1',
        replyText: 'Köszönöm, de mást választottunk.',
        reading: { kind: 'decline', asks: 'Nem kéri a munkát.' },
        raisedOn: 1,
        status: 'waiting',
        // The verdict that confirms the Reading leads: a slip onto win would start a Job.
        verdicts: ['lose', 'win', 'keep-open'],
      },
    ]);
    expect(engine.ledger().map((e) => e.type)).not.toContain('quote-lost');
  });

  it.each([
    ['lose', 'lost'],
    ['win', 'won'],
    ['keep-open', 'open'],
  ] as const)('a decline the Approver answers with %s leaves the Quote %s', async (verdict, status) => {
    const { engine } = setup({ model: readsAs('decline') });
    await engine.sendQuote(quote('Q-1'));
    await engine.receiveReply('Q-1', 'Köszönöm, de mást választottunk.');
    await engine.decide('P-1', { kind: 'reply', verdict });

    expect(engine.view().quotes[0]?.status).toBe(status);
  });

  it.each(['question', 'counter', 'unclear'] as const)('%s raises a reply Proposal and leaves the Quote open', async (kind) => {
    const { engine } = setup({ model: readsAs(kind, 'Pénteken is jó lenne?') });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'Igen, de csak ha pénteken jönnek.');

    const view = engine.view();
    expect(view.quotes[0]?.status).toBe('open');
    expect(view.jobs).toEqual([]);
    expect(view.proposals).toEqual([
      {
        id: 'P-1',
        kind: 'reply',
        quoteId: 'Q-1',
        replyText: 'Igen, de csak ha pénteken jönnek.',
        reading: { kind, asks: 'Pénteken is jó lenne?' },
        raisedOn: 1,
        status: 'waiting',
        verdicts: ['win', 'lose', 'keep-open'],
      },
    ]);
  });
});
