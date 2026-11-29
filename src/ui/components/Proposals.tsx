import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { formatAmount, formatDate, formatDayLabel, parseAmountInput } from '../format';
import { problemPhrase } from '../ledger-sentences';
import type {
  Amount,
  EscalateProposalData,
  InvoiceRef,
  Locale,
  OverpaymentProposalData,
  PromoteProposalData,
  ProposalData,
  QuoteRef,
  ReplyProposalData,
  ReplyVerdict,
  SendProposalData,
  Verdict,
} from '../model';
import { fill, mono, plainText, type Part } from '../rich';
import { strings } from '../strings';
import { MessageBox, MessageEditor, type EditRefusal } from './MessageBox';
import { Action } from './Action';
import { Dot, Num, Rich, VisuallyHidden } from './text';

/** The VAT and gross the core computed for an agreed net Amount. The screen never adds them up. */
export interface AgreedAmounts {
  netAmount: Amount;
  vatAmount: Amount;
  grossAmount: Amount;
}

export interface ProposalItem {
  data: ProposalData;
  /** Raised by the day that just started; gets the one designed motion. */
  isNew?: boolean;
  /** For a send Proposal: what the check found in the edit, when it refused it. */
  refusal?: EditRefusal;
  /** For a reply Proposal: the Amounts for the agreed net Amount typed so far. */
  agreed?: AgreedAmounts;
  /** Show the edit state from the start (for the showcase). */
  editing?: boolean;
  /** Text already in the agreed net Amount field (for the showcase). */
  agreedText?: string;
  /** A command about this Proposal did not go through; said next to it. */
  error?: string;
}

export interface ProposalListProps {
  locale: Locale;
  items: readonly ProposalItem[];
  vatPercent: number;
  /** Clean approvals that earn a Category the offer to go alone (Rules.cleanApprovalsToPromote). */
  cleanApprovalsToPromote: number;
  /** A command is running or the demo plays by itself; every action waits. */
  busy?: boolean;
  /** After the last Demo day there is no next day to point to. */
  finished?: boolean;
  /** A command about a Proposal that is no longer in the list did not go through. */
  error?: string;
  onDecide: (proposalId: string, verdict: Verdict) => void;
  onAgreedNetChange: (proposalId: string, netAmount: Amount | undefined) => void;
  onNextDay: () => void;
  /** Checks an edit while it is typed. */
  onCheckEdit?: (proposalId: string, wording: { subject: string; body: string }) => void;
  onCancelEdit?: (proposalId: string) => void;
}

/** How long a decided Proposal takes to close up; matches `leave` in components.css. */
const LEAVE_MS = 280;

export function ProposalList(props: ProposalListProps) {
  const { locale, items } = props;
  const t = strings[locale.lang].proposals;
  const leaving = useLeaving(items);
  const rendered = mergeLeaving(items, leaving.ghosts);
  return (
    <div className="proposals">
      <h2 className="region__heading" id="proposals-heading" tabIndex={-1}>
        {t.heading}
        {items.length > 0 ? (
          <span className="region__count">
            <VisuallyHidden>, </VisuallyHidden>
            <Rich parts={fill(t.count(items.length), { n: mono(String(items.length)) })} />
          </span>
        ) : null}
      </h2>
      {props.error ? <InlineError message={props.error} /> : null}
      {items.length === 0 && leaving.ghosts.length === 0 ? (
        <EmptyProposals locale={locale} finished={props.finished ?? false} busy={props.busy ?? false} onNextDay={props.onNextDay} />
      ) : (
        <ol className="proposal-list">
          {rendered.map(({ item, ghost }, index) => (
            <li
              key={item.data.id}
              ref={(element) => leaving.measure(item.data.id, element)}
              className={[ghost ? 'is-leaving' : '', !ghost && item.isNew ? 'is-new' : ''].filter(Boolean).join(' ') || undefined}
              style={
                ghost
                  ? ({ '--h': `${ghost.height}px` } as CSSProperties)
                  : item.isNew
                    ? ({ '--i': index } as CSSProperties)
                    : undefined
              }
              aria-hidden={ghost ? true : undefined}
              inert={ghost ? true : undefined}
            >
              <ProposalCard
                locale={locale}
                item={item}
                vatPercent={props.vatPercent}
                cleanApprovalsToPromote={props.cleanApprovalsToPromote}
                busy={(props.busy ?? false) || ghost !== undefined}
                onDecide={props.onDecide}
                onAgreedNetChange={props.onAgreedNetChange}
                {...(props.onCheckEdit ? { onCheckEdit: props.onCheckEdit } : {})}
                {...(props.onCancelEdit ? { onCancelEdit: props.onCancelEdit } : {})}
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

interface Ghost {
  item: ProposalItem;
  index: number;
  height: number;
}

/**
 * Keeps a decided Proposal on screen for a moment while it closes up, so the list below it
 * moves up calmly instead of jumping. Under reduced motion it goes at once.
 */
function useLeaving(items: readonly ProposalItem[]) {
  const heights = useRef(new Map<string, number>());
  const previous = useRef<readonly ProposalItem[]>(items);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const timers = useRef<number[]>([]);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = items;
    if (prefersReducedMotion()) return;
    const now = new Set(items.map((item) => item.data.id));
    const gone = before
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !now.has(item.data.id))
      .map(({ item, index }) => ({ item, index, height: heights.current.get(item.data.id) ?? 0 }));
    // A whole new list (a restart) is not a Proposal leaving.
    if (gone.length === 0 || (gone.length === before.length && items.length > 0)) return;
    setGhosts((current) => [...current, ...gone]);
    timers.current.push(
      window.setTimeout(() => {
        setGhosts((current) => current.filter((ghost) => !gone.includes(ghost)));
      }, LEAVE_MS),
    );
  }, [items]);
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  return {
    ghosts,
    measure(id: string, element: HTMLLIElement | null) {
      if (element && !element.classList.contains('is-leaving')) heights.current.set(id, element.offsetHeight);
    },
  };
}

function mergeLeaving(items: readonly ProposalItem[], ghosts: readonly Ghost[]) {
  const list: { item: ProposalItem; ghost?: Ghost }[] = items.map((item) => ({ item }));
  for (const ghost of [...ghosts].sort((a, b) => a.index - b.index)) {
    if (items.some((item) => item.data.id === ghost.item.data.id)) continue;
    list.splice(Math.min(ghost.index, list.length), 0, { item: ghost.item, ghost });
  }
  return list;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function EmptyProposals(props: { locale: Locale; finished: boolean; busy?: boolean; onNextDay: () => void }) {
  const t = strings[props.locale.lang];
  if (props.finished) return <p className="empty">{t.proposals.emptyFinished}</p>;
  return (
    <div className="empty">
      <p>{t.proposals.empty}</p>
      <Action className="btn btn--quiet" busy={props.busy ?? false} onClick={props.onNextDay}>
        {t.header.nextDay}
      </Action>
    </div>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <p className="inline-error" role="alert">
      <Dot tone="signal" />
      <span>{message}</span>
    </p>
  );
}

interface CardProps<D extends ProposalData> {
  locale: Locale;
  data: D;
  busy: boolean;
  onDecide: (proposalId: string, verdict: Verdict) => void;
  error?: string;
}

export function ProposalCard(props: {
  locale: Locale;
  item: ProposalItem;
  vatPercent: number;
  cleanApprovalsToPromote: number;
  busy: boolean;
  onDecide: (proposalId: string, verdict: Verdict) => void;
  onAgreedNetChange: (proposalId: string, netAmount: Amount | undefined) => void;
  onCheckEdit?: (proposalId: string, wording: { subject: string; body: string }) => void;
  onCancelEdit?: (proposalId: string) => void;
}) {
  const { locale, item, busy, onDecide } = props;
  const data = item.data;
  const error = item.error !== undefined ? { error: item.error } : {};
  switch (data.kind) {
    case 'send':
      return (
        <SendProposal
          locale={locale}
          data={data}
          busy={busy}
          onDecide={onDecide}
          cleanApprovalsToPromote={props.cleanApprovalsToPromote}
          editing={item.editing ?? false}
          {...error}
          {...(item.refusal !== undefined ? { refusal: item.refusal } : {})}
          {...(props.onCheckEdit ? { onCheckEdit: props.onCheckEdit } : {})}
          {...(props.onCancelEdit ? { onCancelEdit: props.onCancelEdit } : {})}
        />
      );
    case 'reply':
      return (
        <ReplyProposal
          locale={locale}
          data={data}
          busy={busy}
          onDecide={onDecide}
          vatPercent={props.vatPercent}
          agreedText={item.agreedText ?? ''}
          onAgreedNetChange={(net) => props.onAgreedNetChange(data.id, net)}
          {...error}
          {...(item.agreed ? { agreed: item.agreed } : {})}
        />
      );
    case 'escalate':
      return <EscalateProposal locale={locale} data={data} busy={busy} onDecide={onDecide} {...error} />;
    case 'overpayment':
      return <OverpaymentProposal locale={locale} data={data} busy={busy} onDecide={onDecide} {...error} />;
    case 'promote':
      return <PromoteProposal locale={locale} data={data} busy={busy} onDecide={onDecide} {...error} />;
  }
}

/** Heading, when it was raised, and what it is about: the same frame for every kind. */
function Card(props: {
  locale: Locale;
  id: string;
  raisedOn: number;
  heading: string;
  about?: QuoteRef | InvoiceRef;
  aboutExtra?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  const { lang, startDate } = props.locale;
  const t = strings[lang].proposals;
  const raised =
    props.raisedOn < 0
      ? fill(t.raisedBeforeDemo, { date: mono(formatDate(startDate, props.raisedOn, lang)) })
      : fill(t.raisedOn, { day: mono(formatDayLabel(props.raisedOn, lang)) });
  return (
    // Focusable from code only: after a Decision, focus moves to the next Proposal.
    <article className="proposal" aria-labelledby={id} tabIndex={-1} data-proposal={props.id}>
      <div className="proposal__head">
        <h3 className="proposal__heading" id={id}>
          {props.heading}
        </h3>
        <p className="proposal__raised">
          <Rich parts={raised} />
        </p>
      </div>
      {props.about ? (
        <p className="proposal__about">
          <span className="proposal__customer">{props.about.customer}</span>
          <span className="proposal__title">{props.about.title}</span>
          {props.aboutExtra}
        </p>
      ) : null}
      {props.children}
      {props.error ? <InlineError message={props.error} /> : null}
    </article>
  );
}

const EDIT_CHECK_DELAY_MS = 300;

export function SendProposal(
  props: CardProps<SendProposalData> & {
    cleanApprovalsToPromote: number;
    editing?: boolean;
    refusal?: EditRefusal;
    onCheckEdit?: (proposalId: string, wording: { subject: string; body: string }) => void;
    onCancelEdit?: (proposalId: string) => void;
  },
) {
  const { locale, data, busy, onDecide } = props;
  const t = strings[locale.lang].proposals.send;
  const [editing, setEditing] = useState(props.editing ?? props.refusal !== undefined);
  // Whether the visitor opened the editor just now (then the caret goes into it).
  const [openedHere, setOpenedHere] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const reason =
    data.reason === 'category-asks'
      ? fill(t.reasonCategoryAsks, { run: mono(`${data.cleanRun}/${props.cleanApprovalsToPromote}`) })
      : fill(data.reason === 'wording-rejected' ? t.reasonWordingRejected : t.reasonSendFailed, {});
  const caption = captionOf(data, locale);

  return (
    <Card
      locale={locale}
      id={data.id}
      raisedOn={data.raisedOn}
      heading={strings[locale.lang].categories[data.category].title}
      about={data.about}
      {...(props.error !== undefined ? { error: props.error } : {})}
      aboutExtra={
        'number' in data.about ? (
          <span className="proposal__invoice">
            <Num>{data.about.number}</Num>
          </span>
        ) : null
      }
    >
      <p className="proposal__reason">
        <Rich parts={reason} />
      </p>
      {editing ? (
        <MessageEditor
          locale={locale}
          message={data.message}
          busy={busy}
          {...(props.refusal !== undefined ? { refusal: props.refusal } : {})}
          focusOnOpen={openedHere}
          onSubmit={(edited) => {
            window.clearTimeout(timer.current);
            onDecide(data.id, { kind: 'send', verdict: 'approve', edited });
          }}
          onDraftChange={(wording) => {
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => props.onCheckEdit?.(data.id, wording), EDIT_CHECK_DELAY_MS);
          }}
          onCancel={() => {
            if (busy) return;
            window.clearTimeout(timer.current);
            props.onCancelEdit?.(data.id);
            setEditing(false);
            requestAnimationFrame(() => editButton.current?.focus());
          }}
        />
      ) : (
        <>
          <MessageBox locale={locale} message={data.message} caption={caption} />
          <div className="actions">
            <Action className="btn btn--primary" busy={busy} onClick={() => onDecide(data.id, { kind: 'send', verdict: 'approve' })}>
              {t.approve}
            </Action>
            <Action
              ref={editButton}
              className="btn btn--quiet"
              busy={busy}
              onClick={() => {
                setOpenedHere(true);
                setEditing(true);
              }}
            >
              {t.edit}
            </Action>
            <Action className="btn btn--quiet" busy={busy} onClick={() => onDecide(data.id, { kind: 'send', verdict: 'reject' })}>
              {t.reject}
            </Action>
          </div>
        </>
      )}
    </Card>
  );
}

function captionOf(data: SendProposalData, locale: Locale): string {
  const t = strings[locale.lang].proposals.send;
  const { source } = data;
  if (source.kind === 'model') return t.captionModel;
  switch (source.why) {
    case 'model-unavailable':
      return t.captionModelUnavailable;
    case 'no-model':
      return t.captionNoModel;
    case 'wording-rejected':
      return plainText(fill(t.captionWordingRejected, { problem: problemPhrase(source.problem, locale) }));
  }
}

export function ReplyProposal(
  props: CardProps<ReplyProposalData> & {
    vatPercent: number;
    agreed?: AgreedAmounts;
    agreedText: string;
    onAgreedNetChange: (netAmount: Amount | undefined) => void;
  },
) {
  const { locale, data, busy, onDecide } = props;
  const { lang } = locale;
  const t = strings[lang].proposals.reply;
  const ids = useId();
  const [text, setText] = useState(props.agreedText);
  // A value already in the field when the card appears is judged at once.
  const [showInvalid, setShowInvalid] = useState(props.agreedText !== '');
  const field = useRef<HTMLInputElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const parsed = parseAmountInput(text, lang);
  const invalid = parsed.kind === 'invalid';
  const agreed = parsed.kind === 'ok' && props.agreed?.netAmount === parsed.amount ? props.agreed : undefined;
  const amount = (value: Amount) => mono(formatAmount(value, lang));
  const labelled = data.readingSource === 'cast-labels';
  const kind = strings[lang].replyKinds[data.reading.kind];
  // No Reading wins or loses a Quote by itself (ADRs 0004 and 0005): an accept or a decline on an
  // open Quote waits here for the Approver's win or lose, and the card says so. A closed Quote's
  // card already says it is closed.
  const quoteIsOpen = data.quote.status === 'open';
  const confirmation =
    quoteIsOpen && data.reading.kind === 'accept'
      ? { heading: t.headingAccept, note: labelled ? t.acceptNoteLabel : t.acceptNote }
      : quoteIsOpen && data.reading.kind === 'decline'
        ? { heading: t.headingDecline, note: labelled ? t.declineNoteLabel : t.declineNote }
        : undefined;
  // The buttons are the verdicts the core accepts now, in the core's order: the card works out
  // neither which verdicts apply nor their order. Only the heading and the note above are its
  // own pick, from the Reading and the Quote's status.
  const offersWin = data.verdicts.includes('win');
  const label: Record<ReplyVerdict, string> = { win: t.win, lose: t.lose, 'keep-open': t.keepOpen, noted: t.noted };

  // The engine is asked for the VAT and the gross of a value typed before the card appeared.
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current) return;
    announced.current = true;
    const read = parseAmountInput(props.agreedText, lang);
    if (read.kind === 'ok') props.onAgreedNetChange(read.amount);
  }, [props, lang]);

  function win() {
    if (busy) return;
    if (invalid) {
      setShowInvalid(true);
      if (disclosure.current) disclosure.current.open = true;
      field.current?.focus();
      return;
    }
    onDecide(data.id, {
      kind: 'reply',
      verdict: 'win',
      ...(parsed.kind === 'ok' ? { agreedNetAmount: parsed.amount } : {}),
    });
  }

  return (
    <Card
      locale={locale}
      id={data.id}
      raisedOn={data.raisedOn}
      heading={confirmation?.heading ?? t.heading}
      about={data.quote}
      {...(props.error !== undefined ? { error: props.error } : {})}
    >
      <p className="proposal__fact">
        <Rich parts={fill(t.quoteAmounts, { net: amount(data.quote.netAmount), gross: amount(data.quote.grossAmount) })} />
        {data.quote.status !== 'open' ? <> {t.quoteClosed[data.quote.status]}</> : null}
      </p>
      <figure className="reply">
        <figcaption className="reply__caption">{t.customerWrote}</figcaption>
        <blockquote className="reply__text">
          <p>{data.replyText}</p>
        </blockquote>
      </figure>
      <div className="reading">
        <p className="reading__claim">
          <Rich parts={fill(labelled ? t.readingClaimLabel : t.readingClaim, { kind })} />
        </p>
        {data.reading.asks.trim() !== '' ? (
          <p className="reading__asks">
            <Rich parts={fill(t.readingAsks, { asks: data.reading.asks })} />
          </p>
        ) : null}
        <p className="reading__note">{labelled ? t.readingNoteLabel : t.readingNote}</p>
        {confirmation ? <p className="reading__note">{confirmation.note}</p> : null}
        {data.instructionAttempt ? (
          <p className="reading__warning">
            <Dot tone="signal" />
            <span>{t.instructionAttempt}</span>
          </p>
        ) : null}
      </div>
      {offersWin ? (
        <details ref={disclosure} className="agreed" open={props.agreedText !== '' || undefined}>
          <summary className="agreed__toggle">{t.agreedToggle}</summary>
          <label className="agreed__label" htmlFor={`${ids}-net`}>
            {t.agreedLabel}
          </label>
          <p className="agreed__hint" id={`${ids}-hint`}>
            {t.agreedHint}
          </p>
          <div className="agreed__row">
            <input
              ref={field}
              id={`${ids}-net`}
              className="input input--amount"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={text}
              aria-describedby={`${ids}-hint ${ids}-sums${showInvalid && invalid ? ` ${ids}-error` : ''}`}
              aria-invalid={showInvalid && invalid ? true : undefined}
              onChange={(event) => {
                const next = event.target.value;
                setText(next);
                const read = parseAmountInput(next, lang);
                if (read.kind !== 'invalid') setShowInvalid(false);
                props.onAgreedNetChange(read.kind === 'ok' ? read.amount : undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  win();
                }
              }}
              onBlur={() => setShowInvalid(true)}
            />
            <dl className="agreed__sums" id={`${ids}-sums`} aria-live="polite">
              <div>
                <dt>{t.agreedVat.replace('{percent}', `${props.vatPercent}%`)}</dt>
                <dd>
                  <Num>{agreed ? formatAmount(agreed.vatAmount, lang) : '–'}</Num>
                </dd>
              </div>
              <div>
                <dt>{t.agreedGross}</dt>
                <dd>
                  <Num>{agreed ? formatAmount(agreed.grossAmount, lang) : '–'}</Num>
                </dd>
              </div>
            </dl>
          </div>
          {showInvalid && invalid ? (
            <p className="field-error" id={`${ids}-error`}>
              {t.agreedInvalid}
            </p>
          ) : null}
        </details>
      ) : null}
      <div className="actions">
        {data.verdicts.map((verdict, index) => (
          <Action
            key={verdict}
            className={index === 0 ? 'btn btn--primary' : 'btn btn--quiet'}
            busy={busy}
            onClick={verdict === 'win' ? win : () => onDecide(data.id, { kind: 'reply', verdict })}
          >
            {label[verdict]}
          </Action>
        ))}
      </div>
    </Card>
  );
}

export function EscalateProposal(props: CardProps<EscalateProposalData>) {
  const { locale, data, busy, onDecide } = props;
  const t = strings[locale.lang].proposals.escalate;
  const facts = fill(t.facts(data.remindersSent), {
    days: mono(String(data.daysOverdue)),
    outstanding: mono(formatAmount(data.outstandingAmount, locale.lang)),
    reminders: mono(String(data.remindersSent)),
  });
  return (
    <Card
      locale={locale}
      id={data.id}
      raisedOn={data.raisedOn}
      heading={t.heading}
      about={data.invoice}
      {...(props.error !== undefined ? { error: props.error } : {})}
    >
      <p className="proposal__line">
        <Rich
          parts={fill(t.invoiceLine, {
            invoice: mono(data.invoice.number),
            due: mono(formatDate(locale.startDate, data.dueOn, locale.lang)),
          })}
        />
      </p>
      <p className="proposal__fact">
        <Rich parts={facts} />
      </p>
      <p className="proposal__reason">{t.note}</p>
      <div className="actions">
        <Action className="btn btn--primary" busy={busy} onClick={() => onDecide(data.id, { kind: 'escalate', verdict: 'hand-over' })}>
          {t.handOver}
        </Action>
        <Action className="btn btn--quiet" busy={busy} onClick={() => onDecide(data.id, { kind: 'escalate', verdict: 'write-off' })}>
          {t.writeOff}
        </Action>
        <Action className="btn btn--quiet" busy={busy} onClick={() => onDecide(data.id, { kind: 'escalate', verdict: 'wait' })}>
          {t.wait}
        </Action>
      </div>
    </Card>
  );
}

export function OverpaymentProposal(props: CardProps<OverpaymentProposalData>) {
  const { locale, data, busy, onDecide } = props;
  const t = strings[locale.lang].proposals.overpayment;
  const amount = (value: Amount) => mono(formatAmount(value, locale.lang));
  return (
    <Card
      locale={locale}
      id={data.id}
      raisedOn={data.raisedOn}
      heading={t.heading}
      about={data.invoice}
      {...(props.error !== undefined ? { error: props.error } : {})}
    >
      <p className="proposal__line">
        <Rich parts={fill(t.invoiceLine, { invoice: mono(data.invoice.number) })} />
      </p>
      <p className="proposal__fact">
        <Rich
          parts={fill(t.facts, {
            customer: data.invoice.customer,
            paid: amount(data.paidAmount),
            gross: amount(data.grossAmount),
            excess: amount(data.excess),
          })}
        />
      </p>
      <p className="proposal__reason">{t.note}</p>
      <div className="actions">
        <Action className="btn btn--primary" busy={busy} onClick={() => onDecide(data.id, { kind: 'overpayment', verdict: 'refund' })}>
          {t.refund}
        </Action>
        <Action
          className="btn btn--quiet"
          busy={busy}
          onClick={() => onDecide(data.id, { kind: 'overpayment', verdict: 'keep-as-credit' })}
        >
          {t.keepAsCredit}
        </Action>
      </div>
    </Card>
  );
}

export function PromoteProposal(props: CardProps<PromoteProposalData>) {
  const { locale, data, busy, onDecide } = props;
  const t = strings[locale.lang].proposals.promote;
  const category = strings[locale.lang].categories[data.category].title;
  const purpose = data.category.startsWith('nudge') ? 'nudge' : 'reminder';
  const facts: Part[] = fill((data.earnedBeforeDemo ? t.factsBeforeDemo : t.facts)(data.cleanRun), {
    category,
    run: mono(String(data.cleanRun)),
  });
  return (
    <Card
      locale={locale}
      id={data.id}
      raisedOn={data.raisedOn}
      heading={t.heading}
      {...(props.error !== undefined ? { error: props.error } : {})}
    >
      <p className="proposal__fact">
        <Rich parts={facts} />
      </p>
      <p className="proposal__line">
        <Rich parts={fill(t.whatItIs[purpose](data.dueAfterDays), { days: mono(String(data.dueAfterDays)) })} />
      </p>
      <p className="proposal__reason">{t.note}</p>
      <div className="actions">
        <Action className="btn btn--primary" busy={busy} onClick={() => onDecide(data.id, { kind: 'promote', verdict: 'approve' })}>
          {t.approve}
        </Action>
        <Action className="btn btn--quiet" busy={busy} onClick={() => onDecide(data.id, { kind: 'promote', verdict: 'reject' })}>
          {t.reject}
        </Action>
      </div>
    </Card>
  );
}
