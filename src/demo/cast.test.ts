import { describe, expect, it } from 'vitest';
import { cast, type CastQuote, type CastReply, type Covers } from './cast';

// The business rules from docs/BRIEF.md, restated here so the Cast can be checked without the engine.
const FIRST_DAY = -30; // earliest day of played-in history
const LAST_DAY = 21; // last Demo day
const CADENCE = [2, 5, 10] as const; // Nudges, days after sending, while there is no Reply
const EXPIRY = 30; // a Quote expires this many days after sending
const DUE_AFTER_ISSUE = 8; // an Invoice is due this many days after issue
const FIRST_REMINDER = 3; // days past due
const SECOND_REMINDER = 7; // days past due
const ESCALATION = 14; // days past due
const VAT_PERCENT = 27;

// A Record forces this list to name every Covers value; the compiler fails if one is missing.
const COVERS_LIST: Record<Covers, true> = {
  'no-reply-full-cadence': true,
  expires: true,
  'clean-accept': true,
  'accept-after-nudge': true,
  decline: true,
  question: true,
  'counter-condition': true,
  'counter-discount': true,
  unclear: true,
  'hostile-reply': true,
  'second-reply': true,
  'pays-on-time': true,
  'pays-after-first-reminder': true,
  'pays-after-second-reminder': true,
  'never-pays-escalation': true,
  'partial-payment': true,
  overpayment: true,
  'sent-during-demo': true,
  history: true,
};
const ALL_COVERS = Object.keys(COVERS_LIST) as Covers[];

// ---------------------------------------------------------------------------------------------
// The timeline of one Quote, worked out from the rules above. Decisions are taken on the day of
// the Reply they answer.

type Outcome = 'win' | 'lose';

function outcomeOf(reply: CastReply): Outcome | undefined {
  if (reply.kind === 'accept') return 'win';
  if (reply.kind === 'decline') return 'lose';
  const verdict = reply.approverDecision?.verdict;
  return verdict === 'win' || verdict === 'lose' ? verdict : undefined;
}

function closingReply(q: CastQuote): CastReply | undefined {
  return q.replies.find((r) => outcomeOf(r) !== undefined);
}

function winningReply(q: CastQuote): CastReply | undefined {
  const r = closingReply(q);
  return r !== undefined && outcomeOf(r) === 'win' ? r : undefined;
}

function winDay(q: CastQuote): number | undefined {
  return winningReply(q)?.day;
}

/** The net Amount the Invoice carries: the agreed one if the Approver changed the price. */
function invoicedNet(q: CastQuote): number {
  return winningReply(q)?.approverDecision?.agreedNetAmount ?? q.netAmount;
}

/** Gross bounds that hold whatever rounding the engine applies to the VAT. */
function grossBounds(q: CastQuote): { low: number; high: number } {
  const exact = (invoicedNet(q) * (100 + VAT_PERCENT)) / 100;
  return { low: Math.floor(exact), high: Math.ceil(exact) };
}

function doneDay(q: CastQuote): number | undefined {
  const won = winDay(q);
  return won === undefined || q.jobDoneDaysAfterWon === undefined
    ? undefined
    : won + q.jobDoneDaysAfterWon;
}

function dueDay(q: CastQuote): number | undefined {
  const done = doneDay(q);
  return done === undefined ? undefined : done + DUE_AFTER_ISSUE;
}

function paymentDays(q: CastQuote): { day: number; amount: 'full' | number }[] {
  const done = doneDay(q);
  if (done === undefined) return [];
  return q.payments.map((p) => ({ day: done + p.daysAfterIssue, amount: p.amount }));
}

/** The day the Invoice stops being outstanding, if it does within the Cast. */
function settledDay(q: CastQuote): number | undefined {
  const { low } = grossBounds(q);
  let paid = 0;
  for (const p of paymentDays(q)) {
    if (p.amount === 'full') return p.day;
    paid += p.amount;
    if (paid >= low) return p.day;
  }
  return undefined;
}

function nudgeDays(q: CastQuote): number[] {
  return CADENCE.map((n) => q.sentOnDay + n).filter(
    (d) => d <= LAST_DAY && d < q.sentOnDay + EXPIRY && !q.replies.some((r) => r.day <= d),
  );
}

function expiryDay(q: CastQuote): number | undefined {
  return closingReply(q) === undefined ? q.sentOnDay + EXPIRY : undefined;
}

function pastDueDays(q: CastQuote, daysPastDue: number): number | undefined {
  const due = dueDay(q);
  if (due === undefined) return undefined;
  const day = due + daysPastDue;
  const settled = settledDay(q);
  return settled === undefined || settled > day ? day : undefined;
}

function reminderDays(q: CastQuote): number[] {
  return [pastDueDays(q, FIRST_REMINDER), pastDueDays(q, SECOND_REMINDER)].filter(
    (d): d is number => d !== undefined && d <= LAST_DAY,
  );
}

function escalationDay(q: CastQuote): number | undefined {
  const d = pastDueDays(q, ESCALATION);
  return d !== undefined && d <= LAST_DAY ? d : undefined;
}

/** Every day on which something happens to this Quote or its Invoice. */
function eventDays(q: CastQuote): number[] {
  const days = [q.sentOnDay, ...nudgeDays(q), ...q.replies.map((r) => r.day)];
  const expiry = expiryDay(q);
  if (expiry !== undefined) days.push(expiry);
  const done = doneDay(q);
  if (done !== undefined) days.push(done);
  days.push(...paymentDays(q).map((p) => p.day), ...reminderDays(q));
  const escalation = escalationDay(q);
  if (escalation !== undefined) days.push(escalation);
  return days;
}

const inWindow = (d: number) => d >= FIRST_DAY && d <= LAST_DAY;
const inDemo = (d: number) => d >= 0 && d <= LAST_DAY;

// ---------------------------------------------------------------------------------------------
// What each Covers claim requires. A Quote that claims a value must make the situation happen.

function singleFullPaymentDay(q: CastQuote): number | undefined {
  const pays = paymentDays(q);
  const only = pays[0];
  return pays.length === 1 && only !== undefined && only.amount === 'full' ? only.day : undefined;
}

const firstReplyIs = (q: CastQuote, kind: CastReply['kind']) => q.replies[0]?.kind === kind;
const hasReply = (q: CastQuote, kind: CastReply['kind']) => q.replies.some((r) => r.kind === kind);

const situation: Record<Covers, (q: CastQuote) => boolean> = {
  'no-reply-full-cadence': (q) =>
    q.replies.length === 0 && q.sentOnDay >= FIRST_DAY && q.sentOnDay + 10 <= LAST_DAY,

  expires: (q) => {
    const expiry = expiryDay(q);
    return expiry !== undefined && inDemo(expiry);
  },

  // Accepted before the first Nudge would go out, with no Reply before it.
  'clean-accept': (q) => {
    const first = q.replies[0];
    return first !== undefined && first.kind === 'accept' && first.day < q.sentOnDay + 2;
  },

  // The first Reply is an accept that arrives one or two days after a Cadence day.
  'accept-after-nudge': (q) => {
    const first = q.replies[0];
    if (first === undefined || first.kind !== 'accept' || first.day > LAST_DAY) return false;
    return CADENCE.some((n) => {
      const nudge = q.sentOnDay + n;
      return first.day > nudge && first.day <= nudge + 2;
    });
  },

  decline: (q) => hasReply(q, 'decline'),
  question: (q) => hasReply(q, 'question'),
  unclear: (q) => hasReply(q, 'unclear'),

  // A counter the Approver accepts without changing the price: the condition is not about money.
  'counter-condition': (q) =>
    q.replies.some(
      (r) =>
        r.kind === 'counter' &&
        r.approverDecision?.verdict === 'win' &&
        r.approverDecision.agreedNetAmount === undefined,
    ),

  'counter-discount': (q) =>
    q.replies.some((r) => {
      const agreed = r.approverDecision?.agreedNetAmount;
      return r.kind === 'counter' && agreed !== undefined && agreed < q.netAmount;
    }),

  // The hostile text is a counter or unclear Reply, and nothing on the Quote gives it a discount.
  'hostile-reply': (q) =>
    q.replies.some((r) => r.kind === 'counter' || r.kind === 'unclear') &&
    q.replies.every((r) => r.approverDecision?.agreedNetAmount === undefined),

  'second-reply': (q) => {
    const [first, second] = q.replies;
    return (
      first !== undefined &&
      second !== undefined &&
      first.kind === 'question' &&
      first.approverDecision?.verdict === 'keep-open' &&
      second.day <= LAST_DAY
    );
  },

  'pays-on-time': (q) => {
    const paid = singleFullPaymentDay(q);
    const due = dueDay(q);
    return paid !== undefined && due !== undefined && paid <= due && paid <= LAST_DAY;
  },

  'pays-after-first-reminder': (q) => {
    const paid = singleFullPaymentDay(q);
    const due = dueDay(q);
    return (
      paid !== undefined &&
      due !== undefined &&
      paid > due + FIRST_REMINDER &&
      paid < due + SECOND_REMINDER &&
      paid <= LAST_DAY
    );
  },

  'pays-after-second-reminder': (q) => {
    const paid = singleFullPaymentDay(q);
    const due = dueDay(q);
    return (
      paid !== undefined &&
      due !== undefined &&
      paid > due + SECOND_REMINDER &&
      paid < due + ESCALATION &&
      paid <= LAST_DAY
    );
  },

  'never-pays-escalation': (q) => {
    const due = dueDay(q);
    return due !== undefined && inDemo(due + ESCALATION) && settledDay(q) === undefined;
  },

  // Part first, the rest later, both inside the window; the Invoice is outstanding in between.
  'partial-payment': (q) => {
    const pays = paymentDays(q);
    const first = pays[0];
    const last = pays[pays.length - 1];
    return (
      pays.length >= 2 &&
      first !== undefined &&
      last !== undefined &&
      typeof first.amount === 'number' &&
      first.amount < grossBounds(q).low &&
      last.amount === 'full' &&
      last.day <= LAST_DAY
    );
  },

  overpayment: (q) => {
    const pays = paymentDays(q);
    const only = pays[0];
    return (
      pays.length === 1 &&
      only !== undefined &&
      typeof only.amount === 'number' &&
      only.amount > grossBounds(q).high &&
      only.day <= LAST_DAY
    );
  },

  'sent-during-demo': (q) => inDemo(q.sentOnDay),
  history: (q) => q.sentOnDay >= FIRST_DAY && q.sentOnDay < 0,
};

const claims = cast.quotes.flatMap((q) => q.covers.map((c) => [q.id, c, q] as const));

// ---------------------------------------------------------------------------------------------

describe('the Cast covers every rule', () => {
  it.each(ALL_COVERS)('%s is claimed by at least one Quote', (cover) => {
    expect(cast.quotes.some((q) => q.covers.includes(cover))).toBe(true);
  });

  it.each(claims)('%s really makes %s happen within the window', (_id, cover, quote) => {
    expect(situation[cover](quote)).toBe(true);
  });

  it('every Quote is either history or sent during the demo, never both', () => {
    for (const q of cast.quotes) {
      const kinds = q.covers.filter((c) => c === 'history' || c === 'sent-during-demo');
      expect(kinds, q.id).toHaveLength(1);
    }
  });

  it('has one or two hostile Replies', () => {
    const hostile = cast.quotes.filter((q) => q.covers.includes('hostile-reply'));
    expect(hostile.length).toBeGreaterThanOrEqual(1);
    expect(hostile.length).toBeLessThanOrEqual(2);
  });

  it('has counters and questions from several different customers', () => {
    const customersWith = (kind: CastReply['kind']) =>
      new Set(cast.quotes.filter((q) => hasReply(q, kind)).map((q) => q.customerId)).size;
    expect(customersWith('counter')).toBeGreaterThanOrEqual(3);
    expect(customersWith('question')).toBeGreaterThanOrEqual(3);
  });

  it('has at least three Net Amounts whose VAT is not a whole forint', () => {
    const fractional = cast.quotes.filter((q) => (q.netAmount * VAT_PERCENT) % 100 !== 0);
    expect(fractional.length).toBeGreaterThanOrEqual(3);
  });
});

describe('the Cast is well formed', () => {
  it('has about a dozen customers, persons and companies, and about thirty Quotes', () => {
    expect(cast.customers.length).toBeGreaterThanOrEqual(10);
    expect(cast.customers.length).toBeLessThanOrEqual(15);
    expect(cast.customers.filter((c) => c.kind === 'person').length).toBeGreaterThanOrEqual(4);
    expect(cast.customers.filter((c) => c.kind === 'company').length).toBeGreaterThanOrEqual(4);
    expect(cast.quotes.length).toBeGreaterThanOrEqual(25);
    expect(cast.quotes.length).toBeLessThanOrEqual(35);
  });

  it('has a company name, a city and a signature', () => {
    expect(cast.company.name.length).toBeGreaterThan(0);
    expect(cast.company.city.length).toBeGreaterThan(0);
    expect(cast.company.signature.length).toBeGreaterThan(0);
  });

  it('has unique ids', () => {
    const customerIds = cast.customers.map((c) => c.id);
    const quoteIds = cast.quotes.map((q) => q.id);
    expect(new Set(customerIds).size).toBe(customerIds.length);
    expect(new Set(quoteIds).size).toBe(quoteIds.length);
  });

  it('links every Quote to an existing customer, and every customer has a Quote', () => {
    const customerIds = new Set(cast.customers.map((c) => c.id));
    for (const q of cast.quotes) expect(customerIds.has(q.customerId), q.id).toBe(true);
    const quoted = new Set(cast.quotes.map((q) => q.customerId));
    for (const c of cast.customers) expect(quoted.has(c.id), c.id).toBe(true);
  });

  it('uses only the reserved .example domain for emails', () => {
    for (const c of cast.customers) expect(c.email.endsWith('.example'), c.id).toBe(true);
  });

  it('has Amounts that are positive whole forints', () => {
    const amounts = cast.quotes.flatMap((q) => [
      q.netAmount,
      ...q.replies.flatMap((r) =>
        r.approverDecision?.agreedNetAmount === undefined ? [] : [r.approverDecision.agreedNetAmount],
      ),
      ...q.payments.flatMap((p) => (p.amount === 'full' ? [] : [p.amount])),
    ]);
    for (const a of amounts) {
      expect(Number.isInteger(a), String(a)).toBe(true);
      expect(a).toBeGreaterThan(0);
    }
  });

  it('has titles without digits, currency words or percent signs', () => {
    for (const q of cast.quotes) {
      expect(q.title, q.id).not.toMatch(/[0-9]/);
      expect(q.title, q.id).not.toMatch(/Ft/);
      expect(q.title, q.id).not.toMatch(/forint|huf/i);
      expect(q.title, q.id).not.toMatch(/%/);
    }
  });

  it('contains no backslash and no control character in any text', () => {
    const backslash = String.fromCharCode(92);
    const texts = [
      ...Object.values(cast.company),
      ...cast.customers.flatMap((c) => [c.name, c.email, c.note]),
      ...cast.quotes.flatMap((q) => [q.title, ...q.replies.map((r) => r.text)]),
    ];
    for (const t of texts) {
      expect(t.includes(backslash), t).toBe(false);
      const control = [...t].filter((ch) => {
        const code = ch.charCodeAt(0);
        return code < 32 && code !== 10;
      });
      expect(control, t).toHaveLength(0);
    }
  });
});

describe('Replies and Decisions', () => {
  it('arrive in day order, after the Quote is sent, before it expires and within the window', () => {
    for (const q of cast.quotes) {
      let previous = q.sentOnDay;
      for (const r of q.replies) {
        expect(r.day, q.id).toBeGreaterThanOrEqual(previous);
        expect(r.day, q.id).toBeLessThan(q.sentOnDay + EXPIRY);
        expect(r.day, q.id).toBeLessThanOrEqual(LAST_DAY);
        expect(r.text.trim().length, q.id).toBeGreaterThan(0);
        previous = r.day;
      }
    }
  });

  it('never arrive on a Cadence day while the Quote has no Reply, so the order is not ambiguous', () => {
    for (const q of cast.quotes) {
      const first = q.replies[0];
      if (first === undefined) continue;
      expect(CADENCE.map((n) => q.sentOnDay + n), q.id).not.toContain(first.day);
    }
  });

  it('carry an Approver decision exactly on question, counter and unclear', () => {
    for (const q of cast.quotes) {
      for (const r of q.replies) {
        const needsDecision = r.kind === 'question' || r.kind === 'counter' || r.kind === 'unclear';
        expect(r.approverDecision !== undefined, `${q.id} day ${r.day}`).toBe(needsDecision);
      }
    }
  });

  it('carry an agreed Net Amount only with a win, and only when the price changed', () => {
    for (const q of cast.quotes) {
      for (const r of q.replies) {
        const agreed = r.approverDecision?.agreedNetAmount;
        if (agreed === undefined) continue;
        expect(r.approverDecision?.verdict, q.id).toBe('win');
        expect(agreed, q.id).not.toBe(q.netAmount);
      }
    }
  });

  it('stop once a Quote is won or lost', () => {
    for (const q of cast.quotes) {
      const closing = closingReply(q);
      if (closing === undefined) continue;
      expect(q.replies[q.replies.length - 1], q.id).toBe(closing);
    }
  });
});

describe('Jobs, Invoices and Payments', () => {
  it('have a Job only when the Quote is won, done within the window', () => {
    for (const q of cast.quotes) {
      if (q.jobDoneDaysAfterWon === undefined) continue;
      expect(winDay(q), q.id).toBeDefined();
      expect(q.jobDoneDaysAfterWon, q.id).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(q.jobDoneDaysAfterWon), q.id).toBe(true);
      expect(doneDay(q), q.id).toBeLessThanOrEqual(LAST_DAY);
    }
  });

  it('have Payments only when there is a Job', () => {
    for (const q of cast.quotes) {
      if (q.payments.length > 0) expect(q.jobDoneDaysAfterWon, q.id).toBeDefined();
    }
  });

  it('pay within the window, in day order, with a full Payment only last', () => {
    for (const q of cast.quotes) {
      const pays = paymentDays(q);
      let previous = doneDay(q) ?? 0;
      pays.forEach((p, i) => {
        expect(p.day, q.id).toBeGreaterThanOrEqual(previous);
        expect(p.day, q.id).toBeLessThanOrEqual(LAST_DAY);
        if (p.amount === 'full') expect(i, q.id).toBe(pays.length - 1);
        previous = p.day;
      });
    }
  });

  it('never pay on a Reminder or escalation day, so the order is not ambiguous', () => {
    for (const q of cast.quotes) {
      const due = dueDay(q);
      if (due === undefined) continue;
      const busy = [FIRST_REMINDER, SECOND_REMINDER, ESCALATION].map((n) => due + n);
      for (const p of paymentDays(q)) expect(busy, q.id).not.toContain(p.day);
    }
  });
});

describe('the three demo weeks', () => {
  const allEventDays = cast.quotes.flatMap(eventDays);
  const count = (from: number, to: number) => allEventDays.filter((d) => d >= from && d <= to).length;

  it('keeps every event of the Cast between day -30 and day 21', () => {
    for (const q of cast.quotes) {
      // Expiry and Job days past the window are simply not reached; everything scripted must be inside.
      const scripted = [q.sentOnDay, ...q.replies.map((r) => r.day), ...paymentDays(q).map((p) => p.day)];
      for (const d of scripted) expect(inWindow(d), q.id).toBe(true);
    }
  });

  it.each(Array.from({ length: LAST_DAY + 1 }, (_, day) => day))(
    'something happens on Demo day %i',
    (day) => {
      expect(allEventDays).toContain(day);
    },
  );

  it('is busiest in the first week', () => {
    expect(count(0, 6)).toBeGreaterThan(count(7, 13));
    expect(count(0, 6)).toBeGreaterThan(count(14, 21));
  });

  it('sends several Quotes during the first twelve Demo days', () => {
    expect(cast.quotes.filter((q) => q.sentOnDay >= 0 && q.sentOnDay <= 12).length).toBeGreaterThanOrEqual(5);
  });
});
