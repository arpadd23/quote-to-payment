// Hand-written stand-ins for the ports, shared by the core's tests.
// They live outside the public entry: nothing in production imports them.

import { createEngine } from './index';
import type {
  Category,
  Customer,
  Engine,
  EngineOptions,
  Entry,
  Invoicing,
  Language,
  Mail,
  MessagePurpose,
  Model,
  OutgoingMessage,
  Reading,
  ReplyKind,
  SlotName,
  Wording,
  WordingRequest,
} from './index';
import { boundedWait, DAY_TURNS } from './test-wait';

export interface RecordingMail extends Mail {
  readonly sent: OutgoingMessage[];
}

export function recordingMail(): RecordingMail {
  const sent: OutgoingMessage[] = [];
  return {
    sent,
    async send(message) {
      sent.push(message);
    },
  };
}

export interface FlakyMail extends RecordingMail {
  /** Every message the core tried to send, including the refused ones. */
  readonly tried: OutgoingMessage[];
  /** Change which messages are refused from here on. */
  refuse(which: (message: OutgoingMessage) => boolean): void;
}

/** A Mail port that refuses the messages `which` picks and records the rest as sent. */
export function flakyMail(which: (message: OutgoingMessage) => boolean): FlakyMail {
  const sent: OutgoingMessage[] = [];
  const tried: OutgoingMessage[] = [];
  let refused = which;
  return {
    sent,
    tried,
    refuse(next) {
      refused = next;
    },
    async send(message) {
      tried.push(message);
      if (refused(message)) throw new Error(`mail server refused ${message.to}`);
      sent.push(message);
    },
  };
}

const stepWords = ['first', 'second', 'third'];

const LF = String.fromCharCode(10);

/**
 * Detail lines with every slot a purpose requires, written out here rather than taken from the
 * core's list, to append to a test Wording that must pass the Wording check whatever else it
 * is about. They start with a blank line, as the details of a standard Wording do.
 */
export const REQUIRED_DETAILS: Readonly<Record<MessagePurpose, string>> = {
  nudge: [LF, 'Ajánlat kelte: {quoteDate}', 'Bruttó összeg: {grossAmount}'].join(LF),
  reminder: [
    LF,
    'Számlaszám: {invoiceNumber}',
    'Fizetési határidő: {dueDate}',
    'Késedelmes napok száma: {daysOverdue}',
    'Még fizetendő: {outstandingAmount}',
  ].join(LF),
};

/** The Wording with every line of its body that carries `slot` taken out; the subject stays as it is. */
export function without(wording: Wording, slot: SlotName): Wording {
  return { subject: wording.subject, body: wording.body.split(LF).filter((line) => !line.includes(`{${slot}}`)).join(LF) };
}

/**
 * A Model whose Wording names the step and purpose in words, so tests can tell steps apart
 * without digits. A Reminder names what is outstanding in its body. Each carries every slot
 * its purpose requires, so it passes the Wording check: a Reminder's other required slots sit
 * in its subject.
 */
export function wordingModel(
  word: (request: WordingRequest) => Wording = (request) => ({
    subject:
      request.purpose === 'nudge'
        ? `About ${request.jobTitle}`
        : `About ${request.jobTitle}: invoice {invoiceNumber}, due {dueDate}, {daysOverdue} days overdue`,
    body:
      request.purpose === 'nudge'
        ? `This is the ${stepWords[request.step - 1] ?? 'later'} nudge. Total {grossAmount}, quoted {quoteDate}.`
        : `This is the ${stepWords[request.step - 1] ?? 'later'} reminder. Outstanding {outstandingAmount}.`,
  }),
): Model {
  return {
    async read() {
      throw new Error('read is not used in these tests');
    },
    async word(request) {
      return word(request);
    },
  };
}

/**
 * A Model whose Reading is scripted. `read` may return anything, because what a Model returns
 * is outside input and the tests need to hand the core garbage too.
 */
export function readingModel(read: (input: { replyText: string; quoteTitle: string; language: Language }) => unknown): Model {
  return {
    async read(input) {
      return read(input) as Reading;
    },
    word: wordingModel().word,
  };
}

/** A Model that always reads a Reply as `kind`, with `asks` as given. */
export function readsAs(kind: ReplyKind, asks = ''): Model {
  return readingModel(() => ({ kind, asks }));
}

export function failingModel(): Model {
  return {
    async read() {
      throw new Error('model down');
    },
    async word() {
      throw new Error('model down');
    },
  };
}

export const unusedInvoicing: Invoicing = {
  async issue() {
    throw new Error('Invoicing is not used in slice 1');
  },
};

export type IssueRequest = Parameters<Invoicing['issue']>[0];

export interface RecordingInvoicing extends Invoicing {
  readonly requests: IssueRequest[];
}

/**
 * An Invoicing port that numbers Invoices PK-2026-001, PK-2026-002 and so on, or hands out
 * `numbers` in order when given, so a test can feed it an empty or repeated number.
 */
export function recordingInvoicing(numbers?: string[]): RecordingInvoicing {
  const requests: IssueRequest[] = [];
  return {
    requests,
    async issue(request) {
      requests.push(request);
      const given = numbers?.shift();
      return { invoiceNumber: given ?? `PK-2026-${String(requests.length).padStart(3, '0')}` };
    },
  };
}

/** A Model that reads every Reply as an accept and words messages with `word`. */
export function acceptingModel(word?: (request: WordingRequest) => Wording): Model {
  return { read: async () => ({ kind: 'accept', asks: '' }), word: wordingModel(word).word };
}

/**
 * Sends Quote `id` today, wins it with an accepting Reply that the Approver confirms, and
 * completes its Job, so that one Invoice is issued today. The engine's Model must read
 * Replies as accept. The reply Proposal it decides uses up one Proposal id.
 */
export async function invoiceFor(engine: Engine, id: string, netAmount = 100000, who: Customer = customer()): Promise<string> {
  await engine.sendQuote(quote(id, { netAmount, customer: who }));
  await winByApproval(engine, id, 'Elfogadjuk.');
  await engine.completeJob(`J-${id}`);
  const invoice = engine.view().invoices.find((i) => i.quoteId === id);
  if (!invoice) throw new Error(`no Invoice for ${id}`);
  return invoice.id;
}

/**
 * Receives a Reply about Quote `id` and answers the reply Proposal it raises with win: the one
 * way a Quote is won. Throws unless exactly that Proposal is waiting.
 */
export async function winByApproval(engine: Engine, id: string, text = 'Elfogadjuk.'): Promise<void> {
  await receiveReplyAndDecide(engine, id, text, 'win');
}

/** As winByApproval, with lose: the one way a Quote is lost. */
export async function loseByApproval(engine: Engine, id: string, text = 'Nem kérjük.'): Promise<void> {
  await receiveReplyAndDecide(engine, id, text, 'lose');
}

async function receiveReplyAndDecide(engine: Engine, id: string, text: string, verdict: 'win' | 'lose'): Promise<void> {
  await engine.receiveReply(id, text);
  const waiting = engine.view().proposals.filter((p) => p.kind === 'reply' && p.quoteId === id && p.status === 'waiting');
  if (waiting.length !== 1 || !waiting[0]) throw new Error(`expected one waiting reply Proposal about ${id}, found ${waiting.length}`);
  await engine.decide(waiting[0].id, { kind: 'reply', verdict });
}

/**
 * Never-event 7, read off a Ledger: the Quotes whose quote-won or quote-lost Entry does not
 * directly follow the Approver's Decision on a reply Proposal about that same Quote, with the
 * verdict `win` or `lose` to match. Empty when every win and every loss was approved.
 */
export function wonOrLostWithoutApprovedDecision(entries: readonly Entry[]): string[] {
  const replyAbout = new Map<string, string>();
  const unapproved: string[] = [];
  entries.forEach((entry, index) => {
    if (entry.type === 'proposal-raised' && entry.proposal.kind === 'reply') replyAbout.set(entry.proposal.id, entry.proposal.quoteId);
    if (entry.type !== 'quote-won' && entry.type !== 'quote-lost') return;
    const before = entries[index - 1];
    const approved =
      before?.type === 'proposal-decided' &&
      before.decision.kind === 'reply' &&
      before.decision.verdict === (entry.type === 'quote-won' ? 'win' : 'lose') &&
      replyAbout.get(before.proposalId) === entry.quoteId;
    if (!approved) unapproved.push(entry.quoteId);
  });
  return unapproved;
}

export function customer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'C-1',
    name: 'Kovács Péter',
    kind: 'person',
    email: 'kovacs.peter@pelda.example',
    ...overrides,
  };
}

export const SIGNATURE = 'Hideg Béla, Példa Klíma Kft.';

/** A sent body as the core builds it: the filled Wording, one blank line, the signature. */
export function signed(body: string, signature: string = SIGNATURE): string {
  return body + LF + LF + signature;
}

export interface Setup {
  engine: Engine;
  mail: RecordingMail;
  options: EngineOptions;
}

export function setup(overrides: Partial<EngineOptions> = {}): Setup {
  const mail = recordingMail();
  const options: EngineOptions = {
    model: wordingModel(),
    mail,
    invoicing: unusedInvoicing,
    language: 'hu',
    startDate: '2026-06-01',
    signature: SIGNATURE,
    ...overrides,
  };
  return { engine: createEngine(options), mail, options };
}

/**
 * An engine rebuilt from the Ledger alone. The opening options are left out on purpose:
 * if the rebuilt view still matches, the state came from the Entries and nowhere else.
 */
export function rebuilt({ engine, options }: Setup): Engine {
  const { alone: _alone, firstDay: _firstDay, entries: _entries, ...rest } = options;
  return createEngine({ ...rest, entries: engine.ledger() });
}

export const allNudgesAlone: readonly Category[] = ['nudge-1', 'nudge-2', 'nudge-3'];

/** Expected text with each underscore standing for a non-breaking space, which is invisible in source. */
export function nb(text: string): string {
  return text.replaceAll('_', String.fromCharCode(160));
}

/** Advances the engine one Demo day at a time until it is on `day`; gives up after DAY_TURNS days. */
export async function advanceTo(engine: Engine, day: number): Promise<void> {
  await boundedWait({
    waitingFor: `the Demo day to reach ${day}`,
    turns: DAY_TURNS,
    until: () => engine.view().day >= day,
    step: () => engine.advanceDay(),
  });
}

export function quote(id: string, overrides: { netAmount?: number; sentOn?: number; customer?: Customer; title?: string } = {}) {
  return {
    id,
    customer: overrides.customer ?? customer(),
    title: overrides.title ?? 'Split klíma telepítése',
    netAmount: overrides.netAmount ?? 100000,
    ...(overrides.sentOn === undefined ? {} : { sentOn: overrides.sentOn }),
  };
}
