import { describe, expect, it } from 'vitest';
import { createEngine } from './index';
import type { Category, Decision, Engine } from './index';
import { advanceTo, customer, quote, rebuilt, recordingMail, setup } from './test-fakes';

/** Sends `count` Quotes on day 0 so that each raises a step-1 Proposal on day 2. */
async function stepOneProposals(engine: Engine, count: number): Promise<string[]> {
  for (let i = 1; i <= count; i++) {
    await engine.sendQuote(quote(`Q-${i}`, { customer: customer({ id: `C-${i}`, email: `c${i}@pelda.example` }) }));
  }
  await advanceTo(engine, 2);
  return engine.view().proposals.map((p) => p.id);
}

function promoteProposals(engine: Engine) {
  return engine.view().proposals.filter((p) => p.kind === 'promote');
}

describe('Promotion', () => {
  it('three clean approvals in nudge-1 raise exactly one promote Proposal, in the command that records the third', async () => {
    const { engine } = setup({ rules: { cleanApprovalsToPromote: 3 } });
    const [a, b, c, d] = await stepOneProposals(engine, 4);

    await engine.decide(a!, { kind: 'send', verdict: 'approve' });
    await engine.decide(b!, { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine)).toEqual([]);

    const before = engine.ledger().length;
    await engine.decide(c!, { kind: 'send', verdict: 'approve' });
    expect(engine.ledger().slice(before).map((e) => e.type)).toEqual(['proposal-decided', 'nudge-sent', 'proposal-raised']);
    expect(promoteProposals(engine)).toEqual([
      { id: 'P-5', kind: 'promote', category: 'nudge-1', raisedOn: 2, status: 'waiting' },
    ]);

    // A fourth clean approval does not raise a second one while the first waits.
    await engine.decide(d!, { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine)).toHaveLength(1);
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 4 });
  });

  it('an edit in between restarts the count', async () => {
    const { engine } = setup({ rules: { cleanApprovalsToPromote: 3 } });
    const [a, b, c, d, e, f] = await stepOneProposals(engine, 6);
    const edited = { subject: 'Rövid kérdés', body: 'Összeg: {grossAmount}, kelte: {quoteDate}' };

    await engine.decide(a!, { kind: 'send', verdict: 'approve' });
    await engine.decide(b!, { kind: 'send', verdict: 'approve' });
    await engine.decide(c!, { kind: 'send', verdict: 'approve', edited });
    await engine.decide(d!, { kind: 'send', verdict: 'approve' });
    await engine.decide(e!, { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine)).toEqual([]);

    await engine.decide(f!, { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine)).toHaveLength(1);
  });

  it('rejecting it sets the run to zero; a new one is raised only after another full run', async () => {
    const { engine } = setup({ rules: { cleanApprovalsToPromote: 2 } });
    const [a, b, c, d] = await stepOneProposals(engine, 4);
    await engine.decide(a!, { kind: 'send', verdict: 'approve' });
    await engine.decide(b!, { kind: 'send', verdict: 'approve' });
    const first = promoteProposals(engine)[0]!;

    await engine.decide(first.id, { kind: 'promote', verdict: 'reject' });
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 0 });

    await engine.decide(c!, { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine).map((p) => p.status)).toEqual(['decided']);
    await engine.decide(d!, { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine).map((p) => p.status)).toEqual(['decided', 'waiting']);
  });

  it.each([
    ['an edit', { kind: 'send', verdict: 'approve', edited: { subject: 'Rövid kérdés', body: 'Összeg: {grossAmount}, kelte: {quoteDate}' } }],
    ['a rejection', { kind: 'send', verdict: 'reject' }],
  ] as [string, Decision][])('%s while a promote Proposal waits withdraws it, since the run it rested on is gone', async (_label, breaking) => {
    const { engine } = setup({ rules: { cleanApprovalsToPromote: 2 } });
    const [a, b, c] = await stepOneProposals(engine, 3);
    await engine.decide(a!, { kind: 'send', verdict: 'approve' });
    await engine.decide(b!, { kind: 'send', verdict: 'approve' });
    const promote = promoteProposals(engine)[0]!;

    await engine.decide(c!, breaking);

    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 0 });
    expect(promoteProposals(engine).map((p) => p.status)).toEqual(['withdrawn']);
    expect(engine.ledger().at(-1)).toMatchObject({ type: 'proposal-withdrawn', proposalId: promote.id, reason: 'run-broken' });
    await expect(engine.decide(promote.id, { kind: 'promote', verdict: 'approve' })).rejects.toThrow(/withdrawn/);
    expect(engine.view().approvalLine['nudge-1'].mode).toBe('ask');
  });

  it('a broken run in another Category leaves a waiting promote Proposal alone', async () => {
    const { engine } = setup({ rules: { cleanApprovalsToPromote: 1 } });
    await engine.sendQuote(quote('Q-1'));
    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@pelda.example' }) }));
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    await advanceTo(engine, 5); // Q-2's step 1 is withdrawn; step 2 is proposed for both
    const stepTwo = engine.view().proposals.find((p) => p.kind === 'send' && p.step === 2 && p.status === 'waiting')!;
    await engine.decide(stepTwo.id, { kind: 'send', verdict: 'reject' });

    expect(promoteProposals(engine).map((p) => [p.category, p.status])).toEqual([['nudge-1', 'waiting']]);
  });

  it('approving it makes the next due step-1 Nudge go alone, while step 2 still asks and waiting step-1 Proposals stay waiting', async () => {
    const { engine, mail } = setup({ rules: { cleanApprovalsToPromote: 2 } });
    const [a, b, c] = await stepOneProposals(engine, 3);
    await engine.decide(a!, { kind: 'send', verdict: 'approve' });
    await engine.decide(b!, { kind: 'send', verdict: 'approve' });
    const promote = promoteProposals(engine)[0]!;

    await engine.decide(promote.id, { kind: 'promote', verdict: 'approve' });
    expect(engine.view().approvalLine['nudge-1'].mode).toBe('alone');
    expect(engine.view().approvalLine['nudge-2'].mode).toBe('ask');
    expect(engine.view().proposals.find((p) => p.id === c)?.status).toBe('waiting');
    expect(engine.ledger().at(-1)).toMatchObject({ type: 'category-promoted', category: 'nudge-1' });

    const sentBefore = mail.sent.length;
    await engine.sendQuote(quote('Q-9', { customer: customer({ id: 'C-9', email: 'c9@pelda.example' }) }));
    await advanceTo(engine, 4);
    expect(mail.sent.slice(sentBefore).map((m) => m.key)).toEqual(['nudge:Q-9:1']);

    await advanceTo(engine, 5);
    expect(mail.sent.slice(sentBefore).map((m) => m.key)).toEqual(['nudge:Q-9:1']);
    const stepTwo = engine.view().proposals.filter((p) => p.kind === 'send' && p.step === 2 && p.status === 'waiting');
    expect(stepTwo.map((p) => p.kind === 'send' && p.about).sort()).toEqual(['Q-1', 'Q-2', 'Q-3']);
  });
});

describe('Promotion and demotion survive a rebuild', () => {
  it('a rebuilt engine, given no alone and no firstDay, has the same view at every stage', async () => {
    const s = setup({ rules: { cleanApprovalsToPromote: 3 }, firstDay: -3, alone: ['nudge-3'] });
    const { engine, mail } = s;
    const check = () => expect(rebuilt(s).view()).toEqual(engine.view());
    const waitingStepOne = (about: string) => {
      const found = engine.view().proposals.find(
        (p) => p.kind === 'send' && p.about === about && p.step === 1 && p.status === 'waiting',
      );
      if (!found) throw new Error(`no waiting step-1 Proposal about ${about}`);
      return found.id;
    };
    const send = async (id: string) => {
      await engine.sendQuote(quote(id, { customer: customer({ id: `C-${id}`, email: `${id}@pelda.example` }) }));
      check();
    };
    const decide = async (proposalId: string, decision: Decision) => {
      await engine.decide(proposalId, decision);
      check();
    };
    check();

    for (const id of ['Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-5']) await send(id);
    await advanceTo(engine, -1);
    check();

    await decide(waitingStepOne('Q-1'), { kind: 'send', verdict: 'approve' });
    await decide(waitingStepOne('Q-2'), { kind: 'send', verdict: 'approve', edited: { subject: 'S', body: '{grossAmount} {quoteDate}' } });
    await decide(waitingStepOne('Q-3'), { kind: 'send', verdict: 'approve' });
    await decide(waitingStepOne('Q-4'), { kind: 'send', verdict: 'approve' });
    expect(promoteProposals(engine)).toEqual([]);
    await decide(waitingStepOne('Q-5'), { kind: 'send', verdict: 'approve' });
    const promote = promoteProposals(engine)[0]!;
    expect(promote).toMatchObject({ category: 'nudge-1', status: 'waiting', raisedOn: -1 });

    await decide(promote.id, { kind: 'promote', verdict: 'approve' });
    await send('Q-9');
    await advanceTo(engine, 1);
    check();
    expect(mail.sent.at(-1)?.key).toBe('nudge:Q-9:1');

    // The rebuilt engine carries on exactly as the original would: step 1 goes alone.
    const resumed = rebuilt(s);
    const resumedMail = recordingMail();
    const carriedOn = createEngine({ ...s.options, mail: resumedMail, entries: engine.ledger() });
    await carriedOn.sendQuote(quote('Q-10', { customer: customer({ id: 'C-10', email: 'q10@pelda.example' }) }));
    await advanceTo(carriedOn, 3);
    expect(resumedMail.sent.map((m) => m.key)).toEqual(['nudge:Q-10:1']);
    expect(resumed.view()).toEqual(engine.view());

    await engine.demote('nudge-1');
    check();
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 0 });

    // Earned again after the demotion, and this time refused.
    for (const id of ['Q-11', 'Q-12', 'Q-13']) await send(id);
    await advanceTo(engine, 3);
    check();
    for (const id of ['Q-11', 'Q-12', 'Q-13']) await decide(waitingStepOne(id), { kind: 'send', verdict: 'approve' });
    const second = promoteProposals(engine).find((p) => p.status === 'waiting')!;
    await decide(second.id, { kind: 'promote', verdict: 'reject' });
    expect(engine.view().approvalLine).toMatchObject({
      'nudge-1': { mode: 'ask', cleanRun: 0 },
      'nudge-3': { mode: 'alone', cleanRun: 0 },
    });
    expect(rebuilt(s).ledger()).toEqual(engine.ledger());
  });
});

describe('demote', () => {
  it('puts a Category back to asking with the run at zero, so its next due Nudge is a Proposal again', async () => {
    const { engine, mail } = setup({ alone: ['nudge-1'] });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:1']);

    await engine.demote('nudge-1');
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 0 });
    expect(engine.ledger().at(-1)).toMatchObject({ type: 'category-demoted', category: 'nudge-1', day: 2 });

    await engine.sendQuote(quote('Q-2', { customer: customer({ id: 'C-2', email: 'b@pelda.example' }) }));
    await advanceTo(engine, 4);
    expect(mail.sent).toHaveLength(1);
    expect(engine.view().proposals).toEqual([expect.objectContaining({ kind: 'send', about: 'Q-2', step: 1, status: 'waiting' })]);
  });

  it('sets the run to zero even when it had grown while the Category went alone', async () => {
    const model = { read: async () => ({ kind: 'unclear' as const, asks: '' }), word: async () => ({ subject: 'x', body: '{dueDate}' }) };
    const { engine } = setup({ model, alone: ['nudge-1'] });
    // A rejected Wording still asks, even in a Category that goes alone, and its approval counts.
    await stepOneProposals(engine, 1);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'alone', cleanRun: 1 });

    await engine.demote('nudge-1');
    expect(engine.view().approvalLine['nudge-1']).toEqual({ mode: 'ask', cleanRun: 0 });
  });

  it('refuses a Category that already asks, and records nothing', async () => {
    const { engine } = setup();
    const before = engine.ledger();
    await expect(engine.demote('nudge-2')).rejects.toThrow(/already asks/);
    expect(engine.ledger()).toEqual(before);
  });

  it('refuses something that is not a Category', async () => {
    const { engine } = setup();
    await expect(engine.demote('nudge-9' as Category)).rejects.toThrow(/not a Category/);
  });
});

describe('the Approval line', () => {
  it('starts closed: every Category asks and has no clean approvals', () => {
    const { engine } = setup();
    expect(engine.view().approvalLine).toEqual({
      'nudge-1': { mode: 'ask', cleanRun: 0 },
      'nudge-2': { mode: 'ask', cleanRun: 0 },
      'nudge-3': { mode: 'ask', cleanRun: 0 },
      'reminder-1': { mode: 'ask', cleanRun: 0 },
      'reminder-2': { mode: 'ask', cleanRun: 0 },
    });
  });

  it('a Category given as alone goes alone and only that one', async () => {
    const { engine, mail } = setup({ alone: ['nudge-2'] });
    expect(engine.view().approvalLine['nudge-2'].mode).toBe('alone');
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 10);

    expect(mail.sent.map((m) => m.key)).toEqual(['nudge:Q-1:2']);
    expect(engine.view().proposals.map((p) => (p.kind === 'send' ? p.step : 0))).toEqual([1, 3]);
  });

  it('approving a send Proposal sends exactly the proposed message, once', async () => {
    const { engine, mail } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const proposal = engine.view().proposals[0];
    if (proposal?.kind !== 'send') throw new Error('expected a send Proposal');

    await engine.decide(proposal.id, { kind: 'send', verdict: 'approve' });

    expect(mail.sent).toEqual([proposal.message]);
    expect(engine.view().proposals[0]?.status).toBe('decided');
    expect(engine.view().quotes[0]?.nudgesSent).toEqual([1]);
    await expect(engine.decide(proposal.id, { kind: 'send', verdict: 'approve' })).rejects.toThrow(/decided/);
    expect(mail.sent).toHaveLength(1);
  });

  it('rejecting a send Proposal sends nothing', async () => {
    const { engine, mail } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'send', verdict: 'reject' });

    expect(mail.sent).toEqual([]);
    expect(engine.view().quotes[0]?.nudgesSent).toEqual([]);
  });

  it('counts the run of clean approvals per Category; an edit or a rejection sets it back to zero', async () => {
    const { engine } = setup();
    const [a, b, c, d, e] = await stepOneProposals(engine, 5);
    const run = () => engine.view().approvalLine['nudge-1'].cleanRun;

    await engine.decide(a!, { kind: 'send', verdict: 'approve' });
    await engine.decide(b!, { kind: 'send', verdict: 'approve' });
    expect(run()).toBe(2);
    await engine.decide(c!, { kind: 'send', verdict: 'approve', edited: { subject: 'Hello', body: 'Total {grossAmount}, dated {quoteDate}' } });
    expect(run()).toBe(0);
    await engine.decide(d!, { kind: 'send', verdict: 'approve' });
    expect(run()).toBe(1);
    await engine.decide(e!, { kind: 'send', verdict: 'reject' });
    expect(run()).toBe(0);
    expect(engine.view().approvalLine['nudge-2'].cleanRun).toBe(0);
  });

  it('an "edit" that leaves the Wording exactly as proposed counts as a clean approval', async () => {
    const { engine } = setup();
    await stepOneProposals(engine, 1);
    const proposal = engine.view().proposals[0];
    if (proposal?.kind !== 'send') throw new Error('expected a send Proposal');

    await engine.decide(proposal.id, { kind: 'send', verdict: 'approve', edited: { ...proposal.wording } });
    expect(engine.view().approvalLine['nudge-1'].cleanRun).toBe(1);
  });

  it('runs are kept per Category', async () => {
    const { engine } = setup();
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });
    await advanceTo(engine, 5);
    await engine.decide('P-2', { kind: 'send', verdict: 'approve' });

    expect(engine.view().approvalLine['nudge-1'].cleanRun).toBe(1);
    expect(engine.view().approvalLine['nudge-2'].cleanRun).toBe(1);
  });

  it('refuses a Decision on an unknown Proposal, of the wrong kind, or a reject that carries an edit', async () => {
    const { engine, mail } = setup();
    await stepOneProposals(engine, 1);

    await expect(engine.decide('P-99', { kind: 'send', verdict: 'approve' })).rejects.toThrow(/no Proposal P-99/);
    await expect(engine.decide('P-1', { kind: 'promote', verdict: 'approve' })).rejects.toThrow(/not promote/);
    await expect(
      engine.decide('P-1', { kind: 'send', verdict: 'reject', edited: { subject: 'x', body: 'y' } }),
    ).rejects.toThrow(/approve/);
    expect(mail.sent).toEqual([]);
    expect(engine.view().proposals[0]?.status).toBe('waiting');
  });

  it('a wording-rejected Proposal is decided like any other send Proposal', async () => {
    const model = { read: async () => ({ kind: 'unclear' as const, asks: '' }), word: async () => ({ subject: 'x', body: '{dueDate}' }) };
    const { engine, mail } = setup({ model, alone: ['nudge-1'] });
    await stepOneProposals(engine, 1);
    await engine.decide('P-1', { kind: 'send', verdict: 'approve' });

    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.body.startsWith('Tisztelt Kovács Péter!')).toBe(true);
  });
});
