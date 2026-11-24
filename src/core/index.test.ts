// The page builds on these names alone. The checks are on types, so `npm run typecheck`
// is what fails if one stops being exported or drifts from the View and Briefing it names.

import { describe, expectTypeOf, it } from 'vitest';
import { checkWording } from './index';
import type {
  Briefing,
  Engine,
  Entry,
  InvoiceStatus,
  InvoiceView,
  JobView,
  MoneyPath,
  Proposal,
  QuoteView,
  ReplyView,
  SlotName,
  Slots,
  Tally,
  View,
  Wording,
  WordingCheck,
  WordingProblem,
  WordingProblemCode,
  WordingRequest,
} from './index';

describe('the public entry', () => {
  it('exports every type the View and the Briefing name', () => {
    expectTypeOf<View['quotes'][number]>().toEqualTypeOf<QuoteView>();
    expectTypeOf<QuoteView['replies'][number]>().toEqualTypeOf<ReplyView>();
    expectTypeOf<View['jobs'][number]>().toEqualTypeOf<JobView>();
    expectTypeOf<View['invoices'][number]>().toEqualTypeOf<InvoiceView>();
    expectTypeOf<InvoiceView['status']>().toEqualTypeOf<InvoiceStatus>();
    expectTypeOf<View['moneyPath']>().toEqualTypeOf<MoneyPath>();
    expectTypeOf<MoneyPath['paid']>().toEqualTypeOf<Tally>();
    expectTypeOf<Briefing['yesterday']['paymentsReceived']>().toEqualTypeOf<Tally>();
    expectTypeOf<Extract<Proposal, { kind: 'send' }>['slots']>().toEqualTypeOf<Slots>();
    expectTypeOf<keyof Slots>().toEqualTypeOf<SlotName>();
    expectTypeOf<Entry['seq']>().toEqualTypeOf<number>();
  });

  it('exports the Number guard: checkWording, engine.checkEdit and the WordingCheck they return', () => {
    expectTypeOf(checkWording).parameters.toEqualTypeOf<[Wording, WordingRequest]>();
    expectTypeOf(checkWording).returns.toEqualTypeOf<WordingCheck>();
    expectTypeOf<Engine['checkEdit']>().returns.toEqualTypeOf<WordingCheck>();
    expectTypeOf<Extract<WordingCheck, { ok: false }>['problem']>().toEqualTypeOf<WordingProblem>();
    expectTypeOf<WordingProblem['code']>().toEqualTypeOf<WordingProblemCode>();
    expectTypeOf<Extract<Entry, { type: 'wording-rejected' }>['problem']>().toEqualTypeOf<WordingProblem>();
  });
});
