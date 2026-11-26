// The spending cap of a recording run. Before a request is sent, its worst-case cost is
// reserved; it is sent only if what has been spent, plus what is in flight, plus this
// reservation stays within the cap. When the answer comes back, the reservation is replaced
// by what the API's usage figures cost at the price of the model that answered. Every
// attempt is its own request: an HTTP retry and a Wording's second attempt reserve again.
//
// Once the cap has refused a request it refuses every later one, so a run that reaches the
// cap stops sending and only waits for the requests already in flight.

import { PRICES, callCostUsd, ratesFor } from './pricing';
import type { Price } from './pricing';
import { AnswerError, TransportError, usesServerFallback } from './transport';
import type { Transport, TransportCall } from './transport';
import type { Usage } from './types';

/**
 * Input tokens added to the byte bound of each request for what the API wraps around the
 * system and user text: message framing and the instructions that come with a structured
 * output format. Generous on purpose; at Haiku 5.5 prices it is about $0.0005 per request.
 */
export const INPUT_OVERHEAD_TOKENS = 4096;

const bytes = (text: string) => new TextEncoder().encode(text).length;

/**
 * No token is shorter than a byte, so the UTF-8 length of the text bounds its token count.
 * The schema is sent too, so its bytes count, and the overhead covers the framing.
 */
export function inputBoundTokens(call: TransportCall): number {
  return bytes(call.system) + bytes(call.user) + bytes(JSON.stringify(call.schema)) + INPUT_OVERHEAD_TOKENS;
}

/**
 * The most one request can cost on its own model: max_tokens of output (thinking included)
 * at the output price, plus the input bound at the dearer of the input and cache-write
 * prices, on the rate card a prompt of that bound would be billed on.
 */
export function worstCaseUsd(call: TransportCall, price: Price): number {
  const input = inputBoundTokens(call);
  const rates = ratesFor(price, input);
  return (call.maxTokens * rates.output + input * Math.max(rates.input, rates.cacheWrite)) / 1_000_000;
}

/** Thrown instead of sending a request the cap does not allow. The request was not sent. */
export class SpendingCapReached extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpendingCapReached';
  }
}

export interface Reservation {
  readonly model: string;
  readonly usd: number;
}

export interface Answered {
  /** The model that answered (`model` in the response). */
  model: string;
  usage: Usage;
  /** A server-side fallback reran the request: the top-level usage then covers only the last attempt. */
  fallbackRan?: boolean;
}

export interface CapState {
  capUsd: number;
  /** Spent before this invocation (from the journal) and in it. */
  spentUsd: number;
  /** Reserved for requests in flight. */
  inFlightUsd: number;
  /** The part of spentUsd from this invocation that no usage figure accounts for (held reservations). */
  unitemisedUsd: number;
  /** Requests reserved and sent in this invocation. */
  sent: number;
  /** Why the cap stopped sending, once it has. */
  stopped?: string;
}

export interface SpendingCap {
  /** Reserves the worst case of one request, or throws SpendingCapReached and stops. */
  reserve(call: TransportCall): Reservation;
  /** The answer came back: its usage at the answering model's price replaces the reservation. */
  settle(reservation: Reservation, answered: Answered): void;
  /** The API refused the request with an error status, which is not billed. */
  release(reservation: Reservation): void;
  /** The outcome is unknown (a timeout, a network failure): the whole reservation counts as spent. */
  hold(reservation: Reservation): void;
  state(): CapState;
}

export interface SpendingCapOptions {
  capUsd: number;
  alreadySpentUsd?: number;
  prices?: Readonly<Record<string, Price>>;
  /** Whether a request for this model can be rerun on another model server-side. */
  fallsBack?: (model: string) => boolean;
}

const usd = (amount: number) => `$${amount.toFixed(4)}`;

/** The reservation for one request: its own worst case, plus the dearest other priced model's when a server-side fallback can rerun it. */
export function reservationUsd(
  call: TransportCall,
  prices: Readonly<Record<string, Price>> = PRICES,
  fallsBack: (model: string) => boolean = usesServerFallback,
): number | undefined {
  const price = prices[call.model];
  if (price === undefined) return undefined;
  const own = worstCaseUsd(call, price);
  if (!fallsBack(call.model)) return own;
  // A declined request can be rerun on another model inside the same call, billed at that model's rates.
  let dearest = 0;
  for (const [model, other] of Object.entries(prices)) {
    if (model !== call.model) dearest = Math.max(dearest, worstCaseUsd(call, other));
  }
  return own + dearest;
}

export function spendingCap(options: SpendingCapOptions): SpendingCap {
  const prices = options.prices ?? PRICES;
  const fallsBack = options.fallsBack ?? usesServerFallback;
  const state: CapState = { capUsd: options.capUsd, spentUsd: options.alreadySpentUsd ?? 0, inFlightUsd: 0, unitemisedUsd: 0, sent: 0 };
  const open = new Set<Reservation>();

  const stop = (reason: string): never => {
    state.stopped ??= reason;
    throw new SpendingCapReached(`Not sent: ${state.stopped}`);
  };
  const close = (reservation: Reservation) => {
    if (!open.delete(reservation)) throw new Error('This reservation was already settled');
    state.inFlightUsd = Math.max(0, state.inFlightUsd - reservation.usd);
  };

  return {
    reserve(call) {
      if (state.stopped !== undefined) return stop(state.stopped);
      const worst = reservationUsd(call, prices, fallsBack);
      if (worst === undefined) return stop(`${call.model} has no price in src/model/pricing.ts, so its cost cannot be bounded`);
      if (state.spentUsd + state.inFlightUsd + worst > state.capUsd) {
        return stop(
          `the next request could cost up to ${usd(worst)}, and ${usd(state.spentUsd)} spent plus ${usd(state.inFlightUsd)} in flight leaves no room for it under the cap`,
        );
      }
      const reservation: Reservation = { model: call.model, usd: worst };
      open.add(reservation);
      state.inFlightUsd += worst;
      state.sent++;
      return reservation;
    },
    settle(reservation, answered) {
      close(reservation);
      const price = prices[answered.model];
      if (price === undefined) {
        state.spentUsd += reservation.usd;
        state.unitemisedUsd += reservation.usd;
        state.stopped ??= `a response came from ${answered.model}, which has no price in src/model/pricing.ts; its cost is counted at its reservation`;
        return;
      }
      const actual = callCostUsd(answered.usage, price);
      // With a fallback the top-level usage covers only the last attempt; the reservation covered both.
      const charge = answered.fallbackRan === true ? Math.max(actual, reservation.usd) : actual;
      state.spentUsd += charge;
      state.unitemisedUsd += charge - actual;
    },
    release(reservation) {
      close(reservation);
    },
    hold(reservation) {
      close(reservation);
      state.spentUsd += reservation.usd;
      state.unitemisedUsd += reservation.usd;
    },
    state: () => ({ ...state }),
  };
}

/**
 * Puts a single-attempt transport (the command line, a fake) behind the cap. The Messages API
 * transport takes the cap itself, because it retries inside one send.
 */
export function withSpendingCap(transport: Transport, cap: SpendingCap): Transport {
  return {
    name: transport.name,
    async send(call) {
      const reservation = cap.reserve(call);
      try {
        const answer = await transport.send(call);
        cap.settle(reservation, { model: answer.model, usage: answer.usage });
        return answer;
      } catch (error) {
        if (error instanceof AnswerError) cap.settle(reservation, { model: error.model, usage: error.usage });
        // An error status is not billed; anything else (a timeout, a crash) may have been.
        else if (error instanceof TransportError && error.status !== undefined) cap.release(reservation);
        else cap.hold(reservation);
        throw error;
      }
    },
  };
}
