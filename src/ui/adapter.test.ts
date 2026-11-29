// The adapter turns the engine's View, Briefing and Ledger into the components' props. These
// tests build it from real runs of the demo (the Cast, played by the driver, with the
// Cast-labels stand-in) and hold the props against the engine's own answers.

/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { createEngine } from '../core/index';
import type { Engine, Model, Proposal } from '../core/index';
import { advanceTo } from '../core/test-fakes';
import { boundedWait, DAY_TURNS } from '../core/test-wait';
import { cast } from '../demo/cast';
import { castLabels } from '../demo/cast-labels';
import { DEMO_LAST_DAY, startDemo, type Demo } from '../demo/driver';
import { simulatedInvoicing } from '../demo/simulated';
import ledgerSource from '../core/ledger.ts?raw';
import { pageData, TIMELINE, type PageData, type PageInput } from './adapter';
import { formatAmount } from './format';
import { ledgerSentence } from './ledger-sentences';
import { segmentsOf } from './message-template';
import type { Language, LedgerItem, MessageContent, ModelOutputSource } from './model';
import { plainText } from './rich';

const LF = String.fromCharCode(10);
const CAST_LABELS: ModelOutputSource = { kind: 'cast-labels' };

function inputOf(demo: Demo, lang: Language, seenThrough = 0, source: ModelOutputSource = CAST_LABELS): PageInput {
  const { engine } = demo;
  const view = engine.view();
  return {
    lang,
    view,
    ledger: engine.ledger(),
    briefing: engine.briefing(view.day),
    demoTotals: engine.totals(0, view.day),
    rules: engine.rules(),
    cast,
    source,
    lastDay: DEMO_LAST_DAY,
    seenThrough,
  };
}

/** Plays the story the Cast's way up to `day`: each morning the Cast's Approver decides first. */
async function demoOn(day: number, lang: Language = 'hu'): Promise<Demo> {
  const demo = await startDemo({ model: castLabels(), language: lang });
  await boundedWait({
    waitingFor: `the demo to reach Demo day ${day}`,
    turns: DAY_TURNS,
    until: () => demo.engine.view().day >= day,
    step: async () => {
      await demo.decideAsCast();
      await demo.nextDay();
    },
  });
  return demo;
}

/** The message exactly as a customer would get it, drawn the way the message box draws it. */
function drawn(message: MessageContent): string {
  const body = segmentsOf(message.template, message.slots)
    .map((segment) => (segment.kind === 'text' ? segment.text : (segment.value ?? `{${segment.name}}`)))
    .join('');
  return body + LF + LF + message.signature;
}

function drawnSubject(message: MessageContent): string {
  return segmentsOf(message.subjectTemplate, message.slots)
    .map((segment) => (segment.kind === 'text' ? segment.text : (segment.value ?? `{${segment.name}}`)))
    .join('');
}

/** Every place in the props where a value went missing or a number went wrong. */
function brokenValues(value: unknown, path = 'props'): string[] {
  if (value === undefined) return [`${path} is undefined`];
  if (typeof value === 'number') return Number.isFinite(value) ? [] : [`${path} is ${value}`];
  if (typeof value === 'string') {
    return /undefined|NaN|[[]object/.test(value) ? [`${path} reads "${value}"`] : [];
  }
  if (Array.isArray(value)) return value.flatMap((item, index) => brokenValues(item, `${path}[${index}]`));
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => brokenValues(inner, `${path}.${key}`));
  }
  return [];
}

function slotNames(template: string): string[] {
  return [...new Set([...template.matchAll(/[{]([a-zA-Z]+)[}]/g)].map((match) => match[1] ?? ''))];
}

function sentencesOf(page: PageData, lang: Language): string[] {
  return page.ledger.map((item) => plainText(ledgerSentence(item, { lang, startDate: cast.company.startDate })));
}

/** What every built page must hold, whatever the day. */
function expectFaithful(page: PageData, demo: Demo, lang: Language) {
  const view = demo.engine.view();
  const waiting = view.proposals.filter((p) => p.status === 'waiting');

  expect(page.day).toBe(view.day);
  expect(page.moneyPath).toEqual(view.moneyPath);
  expect(page.briefing).toEqual(demo.engine.briefing(view.day));
  expect(page.cleanApprovalsToPromote).toBe(demo.engine.rules().cleanApprovalsToPromote);
  expect(page.vatPercent).toBe(demo.engine.rules().vatPercent);

  // Every waiting Proposal once, oldest first, and nothing else.
  expect(page.proposals.map((p) => p.id)).toEqual(waiting.map((p) => p.id));

  for (const data of page.proposals) {
    const proposal = waiting.find((p) => p.id === data.id);
    if (data.kind === 'send' && proposal?.kind === 'send') {
      // Drawn from the Wording and the slots, the message is exactly what approving sends.
      expect(drawn(data.message)).toBe(proposal.message.body);
      // ... with every filled slot kept apart, so the box can mark what code inserted.
      expect(data.message.slots).toEqual(proposal.slots);
      expect(slotNames(data.message.template)).toEqual(slotNames(proposal.wording.body));
      expect(data.message.subjectTemplate).toBe(proposal.wording.subject);
      expect(drawnSubject(data.message)).toBe(proposal.message.subject);
      expect(data.message.subject).toBe(proposal.message.subject);
      expect(data.message.to).toBe(proposal.message.to);
      expect(data.cleanRun).toBe(view.approvalLine[data.category].cleanRun);
    }
    if (data.kind === 'reply' && proposal?.kind === 'reply') {
      const quote = view.quotes.find((q) => q.id === proposal.quoteId);
      expect(data.replyText).toBe(proposal.replyText);
      expect(data.quote).toMatchObject({ netAmount: quote?.netAmount, grossAmount: quote?.grossAmount, status: quote?.status });
      expect(data.quote.customer).toBe(quote?.customer.name);
    }
  }

  expect(page.approvalLine.map((row) => row.category)).toEqual(Object.keys(view.approvalLine));
  for (const row of page.approvalLine) expect(row).toMatchObject(view.approvalLine[row.category]);

  // Sent messages open in place, drawn exactly as they went out.
  const sent = new Map(
    demo.engine
      .ledger()
      .flatMap((entry) => (entry.type === 'nudge-sent' || entry.type === 'reminder-sent' ? [[entry.seq, entry] as const] : [])),
  );
  for (const item of page.ledger) {
    if (item.type !== 'nudge-sent' && item.type !== 'reminder-sent') continue;
    const entry = sent.get(item.seq);
    expect(drawn(item.message)).toBe(entry?.message.body);
    expect(item.message.slots).toEqual(entry?.slots);
    expect(drawnSubject(item.message)).toBe(entry?.message.subject);
    // Drawn from the Wording the Entry records, like a waiting message, whichever route it took.
    expect(item.message.template).toBe(entry?.wording.body.trimEnd());
    expect(item.message.subjectTemplate).toBe(entry?.wording.subject);
  }

  // Every Amount a slot shows is printed the way the page prints the engine's Amounts.
  for (const data of page.proposals) {
    if (data.kind !== 'send' || !('quoteId' in data.about)) continue;
    const invoice = view.invoices.find((i) => i.id === (data.about as { number: string }).number);
    if (invoice && data.message.slots.outstandingAmount !== undefined) {
      expect(data.message.slots.outstandingAmount).toBe(formatAmount(invoice.outstandingAmount, lang));
    }
  }

  expect(brokenValues(page)).toEqual([]);
  for (const sentence of sentencesOf(page, lang)) {
    expect(sentence).not.toMatch(/undefined|NaN|[[]object|[{}]/);
  }
}

describe('pageData on day 0, as the visitor arrives', () => {
  it('holds exactly what the engine says', async () => {
    const demo = await demoOn(0);
    for (const lang of ['hu', 'en'] as const) expectFaithful(pageData(inputOf(demo, lang)), demo, lang);
  });

  it('opens with the waiting Promotion of the second quote follow-up, earned before the demo', async () => {
    const page = pageData(inputOf(await demoOn(0), 'hu'));
    expect(page.proposals[0]).toMatchObject({
      kind: 'promote',
      category: 'nudge-2',
      cleanRun: 5,
      dueAfterDays: 5,
      earnedBeforeDemo: true,
    });
  });

  it('credits every Decision before day 0 to the company’s owner, and none after', async () => {
    const demo = await demoOn(2);
    const page = pageData(inputOf(demo, 'hu'));
    const decided = page.ledger.filter((item) => item.type === 'proposal-decided' || item.type === 'proposal-raised');
    expect(decided.some((item) => item.day < 0)).toBe(true);
    for (const item of decided) expect(item.beforeDemo === true).toBe(item.day < 0);
  });

  it('shows no closing summary before the last day', async () => {
    expect(pageData(inputOf(await demoOn(0), 'hu')).closing).toBeUndefined();
  });
});

describe('pageData on day 3 of the story', () => {
  it('holds exactly what the engine says, in both languages', async () => {
    for (const lang of ['hu', 'en'] as const) {
      const demo = await demoOn(3, lang);
      expectFaithful(pageData(inputOf(demo, lang)), demo, lang);
    }
  });

  it('notes the hostile Reply from the Cast, and only that one', async () => {
    const page = pageData(inputOf(await demoOn(3), 'hu'));
    const replies = page.proposals.flatMap((p) => (p.kind === 'reply' ? [p] : []));
    // Q-20's accept of day 3 waits for the Approver beside them, and is no instruction.
    expect(replies.map((p) => [p.quote.id, p.reading.kind, p.instructionAttempt])).toEqual([
      ['Q-14', 'unclear', true],
      ['Q-19', 'counter', true],
      ['Q-20', 'accept', false],
    ]);
    expect(replies.every((p) => p.readingSource === 'cast-labels')).toBe(true);
  });

  it('marks as new what the latest day brought, and nothing before it', async () => {
    const demo = await demoOn(2);
    await demo.decideAsCast();
    const seenThrough = demo.engine.ledger().length;
    await demo.nextDay();
    const page = pageData(inputOf(demo, 'hu', seenThrough));
    const fresh = page.ledger.filter((item) => item.isNew);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every((item) => item.seq > seenThrough)).toBe(true);
    expect(page.ledger.filter((item) => item.seq > seenThrough).every((item) => item.isNew)).toBe(true);
    expect(page.newProposalIds).toEqual(page.proposals.map((p) => p.id));
  });

  it('captions every waiting message as the built-in standard text, never as a model’s', async () => {
    const page = pageData(inputOf(await demoOn(1), 'hu'));
    const sends = page.proposals.flatMap((p) => (p.kind === 'send' ? [p] : []));
    expect(sends.length).toBeGreaterThan(0);
    expect(sends.every((p) => p.source.kind === 'standard' && p.source.why === 'no-model')).toBe(true);
  });
});

describe('pageData after the last day', () => {
  it('holds exactly what the engine says, and closes with the three weeks in numbers', async () => {
    const demo = await demoOn(DEMO_LAST_DAY);
    const page = pageData(inputOf(demo, 'hu'));
    expectFaithful(page, demo, 'hu');
    expect(page.finished).toBe(true);

    const view = demo.engine.view();
    const totals = demo.engine.totals(0, DEMO_LAST_DAY);
    const { repliesReceived: _notShown, ...shown } = totals;
    expect(page.closing).toEqual({ lastDay: DEMO_LAST_DAY, ...shown, outstandingNotDue: view.moneyPath.invoicesNotDue, outstandingOverdue: view.moneyPath.invoicesOverdue });

    // The core's span agrees with its Briefings: days 0 to 20 are what the Briefings of days 1
    // to 21 cover, and day 21's Payments are read straight off the Ledger.
    const briefings = Array.from({ length: DEMO_LAST_DAY }, (_, i) => demo.engine.briefing(i + 1).yesterday.paymentsReceived);
    const day21 = demo.engine.ledger().flatMap((e) => (e.day === DEMO_LAST_DAY && e.type === 'payment-received' ? [e.amount] : []));
    const paid = [...briefings, { count: day21.length, amount: day21.reduce((a, b) => a + b, 0) }].reduce(
      (t, b) => ({ count: t.count + b.count, amount: t.amount + b.amount }),
      { count: 0, amount: 0 },
    );
    expect(totals.paymentsReceived).toEqual(paid);
    // Known-good figures from the Cast, played as the page's autoplay plays it (a Decision before
    // each next day, none on day 21): sixteen Quotes go out from day 0 to day 17, eleven are won,
    // one is lost (Q-27's decline, by the Approver on day 15), eleven Payments come in, and
    // Q-31's accept of day 21 is still waiting.
    const { quotesSent, quotesWon, quotesLost, paymentsReceived } = page.closing!;
    expect([quotesSent.count, quotesWon.count, quotesLost, paymentsReceived.count]).toEqual([16, 11, 1, 11]);
    expect(page.proposals.flatMap((p) => (p.kind === 'reply' ? [`${p.quote.id} ${p.reading.kind} ${p.raisedOn}`] : []))).toEqual(['Q-31 accept 21']);
  });

  it('shows the core’s totals and money path in the closing summary, never a count of its own', async () => {
    // Figures no Ledger of this story could produce: if the page counted Entries itself, or
    // added Amounts, these would not come through untouched.
    const t = (count: number, amount: number) => ({ count, amount });
    const sentinel = {
      nudgesSent: 101,
      remindersSent: 102,
      repliesReceived: 103,
      quotesSent: t(104, 1_000_001),
      quotesWon: t(105, 1_000_002),
      quotesLost: 106,
      quotesExpired: 107,
      invoicesIssued: t(108, 1_000_003),
      paymentsReceived: t(109, 1_000_004),
    };
    const demo = await demoOn(DEMO_LAST_DAY);
    const input = inputOf(demo, 'hu');
    const moneyPath = { ...input.view.moneyPath, invoicesNotDue: t(201, 2_000_001), invoicesOverdue: t(202, 2_000_002) };
    const page = pageData({ ...input, demoTotals: sentinel, view: { ...input.view, moneyPath } });
    const { repliesReceived: _notShown, ...shown } = sentinel;
    expect(page.closing).toEqual({ lastDay: DEMO_LAST_DAY, ...shown, outstandingNotDue: t(201, 2_000_001), outstandingOverdue: t(202, 2_000_002) });
    expect(page.moneyPath).toEqual(moneyPath);
  });

  it('says what was still owed after each Payment, as a replay of the engine had it', async () => {
    const page = pageData(inputOf(await demoOn(DEMO_LAST_DAY), 'hu'));
    const payments = page.ledger.flatMap((item) => (item.type === 'payment-received' ? [item] : []));
    // Q-09 pays 700 000 Ft of 1 433 513 Ft on day 3, then the rest on day 10 (the Cast's script).
    const bistro = payments.filter((p) => p.quoteId === 'Q-09');
    expect(bistro.map((p) => [p.day, p.amount, p.outstandingAfter])).toEqual([
      [3, 700_000, 733_513],
      [10, 733_513, 0],
    ]);
  });
});

// ---- Every Entry type ----------------------------------------------------------------------

/** The Entry types as ledger.ts declares them, read from the source so a new one cannot hide. */
function declaredEntryTypes(): string[] {
  const start = ledgerSource.indexOf('export type Fact');
  const end = ledgerSource.indexOf('export type Entry');
  return [...ledgerSource.slice(start, end).matchAll(/type: '([a-z-]+)'/g)].map((match) => match[1] ?? '');
}

const testCast = {
  company: { name: 'Próba Kft.', city: 'Kecskemét', startDate: '2026-06-01' as const, signature: 'Próba Péter' },
  customers: [],
  quotes: [],
};

/** A run with rough ports that makes the engine write every kind of Entry it has. */
async function roughRun(): Promise<Engine> {
  const failing = new Set<string>(['nudge:Q-C:2']);
  const model: Model = {
    async read({ replyText }) {
      if (replyText === 'olvashatatlan') throw new Error('no reading');
      return { kind: replyText === 'igen' ? 'accept' : replyText === 'nem' ? 'decline' : 'question', asks: '' };
    },
    async word(request) {
      if (request.jobTitle === 'hallgatag munka') throw new Error('no wording');
      if (request.jobTitle === 'számos munka' && request.purpose === 'nudge') {
        return { subject: 'Szia', body: 'Fizess 5 forintot {grossAmount}' };
      }
      return {
        subject: 'Jó napot',
        body: request.purpose === 'nudge' ? 'Kedves szavak {grossAmount}, {quoteDate}' : 'Kedves szavak {outstandingAmount}, {invoiceNumber}, {dueDate}, {daysOverdue}',
      };
    },
  };
  const engine = createEngine({
    model,
    mail: {
      async send(message) {
        if (failing.has(message.key)) throw new Error('refused');
      },
    },
    invoicing: simulatedInvoicing({ prefix: 'PR', year: 2026 }),
    language: 'hu',
    startDate: testCast.company.startDate,
    signature: testCast.company.signature,
    rules: { cleanApprovalsToPromote: 1 },
    alone: ['nudge-2'],
  });
  const customer = (id: string) => ({ id, name: `Ügyfél ${id}`, kind: 'company' as const, email: `${id}@example.test` });
  const titles: Record<string, string> = {
    A: 'számos munka',
    B: 'egyszerű munka',
    C: 'hallgatag munka',
    D: 'második munka',
    E: 'harmadik munka',
    F: 'elfeledett munka',
  };
  for (const [key, title] of Object.entries(titles)) {
    await engine.sendQuote({ id: `Q-${key}`, customer: customer(`C-${key}`), title, netAmount: 100_000 });
  }
  const waiting = (match: (p: Proposal) => boolean) => {
    const found = engine.view().proposals.find((p) => p.status === 'waiting' && match(p));
    if (!found) throw new Error('no such waiting Proposal');
    return found.id;
  };
  const sendAbout = (about: string) => waiting((p) => p.kind === 'send' && p.about === about);

  await advanceTo(engine, 2);
  await engine.decide(sendAbout('Q-B'), { kind: 'send', verdict: 'approve' });
  await engine.decide(waiting((p) => p.kind === 'promote'), { kind: 'promote', verdict: 'approve' });
  await engine.decide(sendAbout('Q-C'), { kind: 'send', verdict: 'reject' });
  await engine.decide(sendAbout('Q-D'), {
    kind: 'send',
    verdict: 'approve',
    edited: { subject: 'Jó napot', body: 'Más kedves szavak {grossAmount}, {quoteDate}' },
  });
  await engine.demote('nudge-1');
  await engine.receiveReply('Q-E', 'talán');
  await engine.decide(waiting((p) => p.kind === 'reply' && p.quoteId === 'Q-E'), {
    kind: 'reply',
    verdict: 'win',
    agreedNetAmount: 90_000,
  });
  await engine.receiveReply('Q-A', 'olvashatatlan');
  await engine.decide(waiting((p) => p.kind === 'reply' && p.quoteId === 'Q-A'), { kind: 'reply', verdict: 'win' });
  await engine.receiveReply('Q-B', 'nem');
  // A decline is lost, and an accept won, only by the Approver's Decision.
  await engine.decide(waiting((p) => p.kind === 'reply' && p.quoteId === 'Q-B'), { kind: 'reply', verdict: 'lose' });
  await advanceTo(engine, 5);
  await engine.receiveReply('Q-D', 'igen');
  await engine.decide(waiting((p) => p.kind === 'reply' && p.quoteId === 'Q-D'), { kind: 'reply', verdict: 'win' });
  for (const job of ['J-Q-E', 'J-Q-A', 'J-Q-D']) await engine.completeJob(job);
  const invoiceOf = (quoteId: string) => engine.view().invoices.find((i) => i.quoteId === quoteId)?.id ?? '';
  await engine.receivePayment(invoiceOf('Q-E'), 200_000);
  await engine.decide(waiting((p) => p.kind === 'overpayment'), { kind: 'overpayment', verdict: 'refund' });
  await advanceTo(engine, 5 + 8 + 3);
  await engine.decide(sendAbout(invoiceOf('Q-A')), { kind: 'send', verdict: 'approve' });
  await engine.receivePayment(invoiceOf('Q-A'), 10_000);
  await advanceTo(engine, 5 + 8 + 14);
  await engine.decide(waiting((p) => p.kind === 'escalate' && p.invoiceId === invoiceOf('Q-A')), {
    kind: 'escalate',
    verdict: 'write-off',
  });
  await engine.decide(waiting((p) => p.kind === 'escalate' && p.invoiceId === invoiceOf('Q-D')), {
    kind: 'escalate',
    verdict: 'hand-over',
  });
  await advanceTo(engine, 31);
  return engine;
}

function roughInput(engine: Engine, source: ModelOutputSource): PageInput {
  const view = engine.view();
  return {
    lang: 'hu',
    view,
    ledger: engine.ledger(),
    briefing: engine.briefing(view.day),
    demoTotals: engine.totals(0, view.day),
    rules: engine.rules(),
    cast: testCast,
    source,
    lastDay: 99,
    seenThrough: 0,
  };
}

const RECORDED: ModelOutputSource = { kind: 'recorded', recordedOn: '2026-11-01', model: 'test', costUsd: 0.1 };

describe('a sent message on the timeline', () => {
  it('is drawn from its Wording and slots, even when a slot’s value also appears in the words', async () => {
    // The job title supplies a digit the Number guard allows, and it equals the days overdue.
    const wording = { subject: 'Számla: {invoiceNumber}, határidő: {dueDate}', body: 'A 3 db split klíma számlája {daysOverdue} napja lejárt, nyitott: {outstandingAmount}.' };
    const model: Model = {
      read: async () => ({ kind: 'accept', asks: '' }),
      word: async (request) => (request.purpose === 'reminder' ? wording : { subject: 'Ajánlat', body: 'Összesen {grossAmount}.' }),
    };
    const engine = createEngine({
      model,
      mail: { send: async () => undefined },
      invoicing: simulatedInvoicing({ prefix: 'PR', year: 2026 }),
      language: 'hu',
      startDate: testCast.company.startDate,
      signature: testCast.company.signature,
      alone: ['reminder-1'],
    });
    const customer = { id: 'C-1', name: 'Ügyfél Egy', kind: 'company' as const, email: 'c1@example.test' };
    await engine.sendQuote({ id: 'Q-1', customer, title: '3 db split klíma', netAmount: 100_000 });
    await engine.receiveReply('Q-1', 'igen');
    await engine.decide('P-1', { kind: 'reply', verdict: 'win' });
    await engine.completeJob('J-Q-1');
    await advanceTo(engine, 8 + 3);

    const page = pageData(roughInput(engine, RECORDED));
    const item = page.ledger.find((i): i is Extract<LedgerItem, { type: 'reminder-sent' }> => i.type === 'reminder-sent');
    expect(item?.message.template).toBe(wording.body);
    expect(item?.message.subjectTemplate).toBe(wording.subject);
    expect(item?.message.slots).toMatchObject({ daysOverdue: '3' });
    const entry = engine.ledger().find((e) => e.type === 'reminder-sent');
    expect(item && drawn(item.message)).toBe(entry?.message.body);
  });
});

describe('a reply Proposal on the page', () => {
  it('offers the verdicts the core gives it, in its order: lose first for a decline on an open Quote, only noted on a lost one', async () => {
    const model: Model = {
      read: async ({ replyText }) => ({ kind: replyText === 'nem' ? 'decline' : 'question', asks: '' }),
      word: async () => {
        throw new Error('no Wording is due in this run');
      },
    };
    const engine = createEngine({
      model,
      mail: { send: async () => undefined },
      invoicing: simulatedInvoicing({ prefix: 'PR', year: 2026 }),
      language: 'hu',
      startDate: testCast.company.startDate,
      signature: testCast.company.signature,
    });
    const customer = (id: string) => ({ id, name: `Ügyfél ${id}`, kind: 'company' as const, email: `${id}@example.test` });
    await engine.sendQuote({ id: 'Q-1', customer: customer('C-1'), title: 'nyitott munka', netAmount: 100_000 });
    await engine.sendQuote({ id: 'Q-2', customer: customer('C-2'), title: 'elveszett munka', netAmount: 100_000 });
    await engine.sendQuote({ id: 'Q-3', customer: customer('C-3'), title: 'elutasított munka', netAmount: 100_000 });
    // The page needs a Briefing, so one morning; no Nudge is due yet.
    await advanceTo(engine, 1);
    await engine.receiveReply('Q-1', 'mikor?');
    await engine.receiveReply('Q-2', 'nem');
    await engine.decide(engine.view().proposals.find((p) => p.kind === 'reply' && p.quoteId === 'Q-2')!.id, { kind: 'reply', verdict: 'lose' });
    await engine.receiveReply('Q-2', 'mégis?');
    await engine.receiveReply('Q-3', 'nem');

    const page = pageData(roughInput(engine, RECORDED));
    const replies = page.proposals.flatMap((p) => (p.kind === 'reply' ? [[p.quote.id, p.quote.status, p.verdicts]] : []));
    expect(replies).toEqual([
      ['Q-1', 'open', ['win', 'lose', 'keep-open']],
      ['Q-2', 'lost', ['noted']],
      ['Q-3', 'open', ['lose', 'win', 'keep-open']],
    ]);
  });
});

describe('the timeline and every Entry type', () => {
  it('has a decision, shown or not, for every Entry type ledger.ts declares', () => {
    expect(Object.keys(TIMELINE).sort()).toEqual([...declaredEntryTypes()].sort());
  });

  it('turns every shown Entry of a run that writes every kind into a sentence in both languages', async () => {
    const engine = await roughRun();
    const written = new Set(engine.ledger().map((entry) => entry.type));
    // The run really does write every kind there is.
    expect([...written].sort()).toEqual([...declaredEntryTypes()].sort());

    const page = pageData(roughInput(engine, RECORDED));
    const shownTypes = new Set<string>(page.ledger.map((item) => item.type));
    const expectedShown = Object.entries(TIMELINE)
      .filter(([, show]) => show !== 'hidden')
      .map(([type]) => type);
    expect([...shownTypes].sort()).toEqual(expectedShown.sort());
    for (const lang of ['hu', 'en'] as const) {
      for (const sentence of sentencesOf(page, lang)) {
        expect(sentence).not.toMatch(/undefined|NaN|[[]object|[{}]/);
        expect(sentence.length).toBeGreaterThan(10);
      }
    }
    expect(brokenValues(page)).toEqual([]);

    // With the Cast-labels stand-in a model failure is not news: every message would carry one.
    const labelled = pageData(roughInput(engine, CAST_LABELS));
    expect(labelled.ledger.some((item) => item.type === 'model-failed')).toBe(false);
  });

  it('names what the check refused in a rejected Wording, in its own words', async () => {
    const page = pageData(roughInput(await roughRun(), RECORDED));
    const rejected = page.ledger.find((item): item is Extract<LedgerItem, { type: 'wording-rejected' }> => item.type === 'wording-rejected');
    expect(rejected?.problem).toEqual({ code: 'digit', found: '5' });
    expect(sentencesOf(page, 'hu').find((s) => s.includes('visszadobta'))).toBe(
      'A modell szövegét a rendszer visszadobta, mert a szövegben saját szám áll („5”), és az alapszöveggel kér jóváhagyást: első ajánlat-emlékeztető, Ügyfél C-A.',
    );
  });
});
