// One sentence per Ledger Entry. The words come from strings.ts; Amounts, dates and invoice
// numbers are inserted as mono parts, because they are numbers the code owns.

import { formatAmount, formatDate } from './format';
import type { InvoiceRef, LedgerItem, Locale, ProposalRef, QuoteRef, Verdict, WordingProblem, WordingProblemCode } from './model';
import { fill, mono, type Part } from './rich';
import { strings, type RefusalAdvice } from './strings';

export function ledgerSentence(item: LedgerItem, locale: Locale): Part[] {
  const { lang } = locale;
  const t = strings[lang].ledger.sentences;
  const amount = (value: number) => mono(formatAmount(value, lang));
  const category = (c: Parameters<typeof categoryInSentence>[0]) => categoryInSentence(c, locale);
  const quote = (q: QuoteRef) => ({ customer: q.customer, title: q.title });

  switch (item.type) {
    case 'ledger-opened':
      return item.alone.length === 0
        ? fill(t.ledgerOpened, {})
        : fill(t.ledgerOpenedAlone, {
            categories: item.alone.map((c) => category(c)).join(strings[lang].ledger.listSeparator),
          });
    case 'day-started':
      return fill(t.dayStarted, {});
    case 'quote-sent':
      return fill(t.quoteSent, { ...quote(item.quote), gross: amount(item.grossAmount) });
    case 'quote-expired':
      return fill(t.quoteExpired, quote(item.quote));
    case 'quote-lost':
      return fill(t.quoteLost, quote(item.quote));
    case 'reading-failed':
      return fill(t.readingFailed, quote(item.quote));
    case 'reply-received':
      return fill(item.readingSource === 'model' ? t.replyReceived : t.replyReceivedLabel, {
        ...quote(item.quote),
        kind: strings[lang].replyKinds[item.kind],
      });
    case 'quote-won':
      return fill(t.quoteWon, { ...quote(item.quote), gross: amount(item.grossAmount) });
    case 'model-failed':
      return fill(t.modelFailed, { category: category(item.category), customer: item.about.customer });
    case 'wording-rejected':
      return fill(t.wordingRejected, {
        problem: problemPhrase(item.problem, locale),
        category: category(item.category),
        customer: item.about.customer,
      });
    case 'mail-failed':
      return fill(t.mailFailed, { category: category(item.category), customer: item.about.customer });
    case 'nudge-sent':
      return fill(t.nudgeSent, { ...quote(item.quote), category: category(item.category) });
    case 'proposal-raised':
      return fill(item.beforeDemo ? t.proposalRaisedBeforeDemo : t.proposalRaised, {
        what: proposalRef(item.proposal, locale),
      });
    case 'proposal-decided':
      return decidedSentence(item.proposal, item.verdict, locale, item.beforeDemo === true);
    case 'proposal-withdrawn':
      return fill(t.proposalWithdrawn, {
        reason: t.withdrawnReasons[item.reason],
        what: proposalRef(item.proposal, locale),
      });
    case 'category-promoted':
      return fill(t.categoryPromoted, { category: category(item.category) });
    case 'category-demoted':
      return fill(t.categoryDemoted, { category: category(item.category) });
    case 'invoice-issued':
      return fill(t.invoiceIssued, {
        invoice: mono(item.invoice.number),
        customer: item.invoice.customer,
        gross: amount(item.grossAmount),
        due: mono(formatDate(locale.startDate, item.dueOn, lang)),
      });
    case 'reminder-sent':
      return fill(t.reminderSent, {
        customer: item.invoice.customer,
        category: category(item.category),
        invoice: mono(item.invoice.number),
      });
    case 'payment-received':
      return item.outstandingAfter === 0
        ? fill(t.paymentReceivedFull, {
            customer: item.invoice.customer,
            amount: amount(item.amount),
            invoice: mono(item.invoice.number),
          })
        : fill(t.paymentReceivedPart, {
            customer: item.invoice.customer,
            amount: amount(item.amount),
            invoice: mono(item.invoice.number),
            outstanding: amount(item.outstandingAfter),
          });
    case 'invoice-written-off':
      return fill(t.invoiceWrittenOff, {
        amount: amount(item.amount),
        invoice: mono(item.invoice.number),
        customer: item.invoice.customer,
      });
  }
}

/** What a failed Wording check found, as a clause in the page's language. */
export function problemPhrase(problem: WordingProblem, locale: Locale): Part[] {
  return fill(strings[locale.lang].proposals.problems[problem.code], { found: problem.found });
}

/**
 * For each problem the Wording check can report, the advice an Approver gets when it refuses
 * an edit. A new problem code does not compile until it is given its advice here.
 */
const WORDING_CHECK_ADVICE: Record<WordingProblemCode, RefusalAdvice> = {
  digit: 'numbers',
  percent: 'numbers',
  currency: 'numbers',
  discount: 'numbers',
  'number-word': 'numbers',
  'date-word': 'numbers',
  'earlier-message': 'earlierMessage',
  collection: 'collection',
  'unknown-slot': 'slots',
  'slot-not-allowed': 'slots',
  'unmatched-brace': 'slots',
  'missing-slot': 'missingSlot',
  empty: 'empty',
};

/** The refusal of an Approver's edit: what was found, and what to do about it. */
export function refusalSentence(problem: WordingProblem, locale: Locale): Part[] {
  const t = strings[locale.lang].proposals.send;
  return fill(t.refusal, { problem: problemPhrase(problem, locale), advice: t.refusalAdvice[WORDING_CHECK_ADVICE[problem.code]] });
}

function categoryInSentence(category: keyof (typeof strings)['hu']['categories'], locale: Locale): string {
  return strings[locale.lang].categories[category].inSentence;
}

function isInvoice(about: QuoteRef | InvoiceRef): about is InvoiceRef {
  return 'number' in about;
}

/** How a Proposal is named inside a sentence. */
export function proposalRef(proposal: ProposalRef, locale: Locale): Part[] {
  const { lang } = locale;
  const t = strings[lang].ledger.proposalRefs;
  switch (proposal.kind) {
    case 'send':
      return fill(t.send, {
        category: categoryInSentence(proposal.category, locale),
        customer: proposal.about.customer,
      });
    case 'reply':
      return fill(t.reply, { customer: proposal.quote.customer, title: proposal.quote.title });
    case 'escalate':
      return fill(t.escalate, { invoice: mono(proposal.invoice.number), customer: proposal.invoice.customer });
    case 'overpayment':
      return fill(t.overpayment, {
        excess: mono(formatAmount(proposal.excess, lang)),
        customer: proposal.invoice.customer,
      });
    case 'promote':
      return fill(t.promote, { category: categoryInSentence(proposal.category, locale) });
  }
}

function decidedSentence(proposal: ProposalRef, verdict: Verdict, locale: Locale, beforeDemo: boolean): Part[] {
  const { lang } = locale;
  const sentences = strings[lang].ledger.sentences;
  const t = beforeDemo ? sentences.decidedBeforeDemo : sentences.decided;
  const what = proposalRef(proposal, locale);
  switch (verdict.kind) {
    case 'send':
      if (verdict.verdict === 'reject') return fill(t.sendReject, { what });
      return fill(verdict.edited ? t.sendApproveEdited : t.sendApprove, { what });
    case 'reply': {
      if (proposal.kind !== 'reply') break;
      const quote = { title: proposal.quote.title, customer: proposal.quote.customer };
      if (verdict.verdict === 'lose') return fill(t.replyLose, quote);
      if (verdict.verdict === 'keep-open') return fill(t.replyKeepOpen, quote);
      if (verdict.verdict === 'noted') return fill(t.replyNoted, quote);
      return verdict.agreedNetAmount === undefined
        ? fill(t.replyWin, quote)
        : fill(t.replyWinAgreed, { ...quote, net: mono(formatAmount(verdict.agreedNetAmount, lang)) });
    }
    case 'escalate': {
      if (proposal.kind !== 'escalate') break;
      const invoice = { invoice: mono(proposal.invoice.number), customer: proposal.invoice.customer };
      if (verdict.verdict === 'hand-over') return fill(t.escalateHandOver, invoice);
      if (verdict.verdict === 'write-off') return fill(t.escalateWriteOff, invoice);
      return fill(t.escalateWait, invoice);
    }
    case 'overpayment': {
      if (proposal.kind !== 'overpayment') break;
      const values = { excess: mono(formatAmount(proposal.excess, lang)), customer: proposal.invoice.customer };
      return fill(verdict.verdict === 'refund' ? t.overpaymentRefund : t.overpaymentKeepAsCredit, values);
    }
    case 'promote': {
      if (proposal.kind !== 'promote') break;
      const values = { category: categoryInSentence(proposal.category, locale) };
      return fill(verdict.verdict === 'approve' ? t.promoteApprove : t.promoteReject, values);
    }
  }
  throw new Error(`A ${verdict.kind} verdict cannot decide a ${proposal.kind} Proposal`);
}

export { isInvoice };
