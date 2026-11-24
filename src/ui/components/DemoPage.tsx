import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type {
  Amount,
  ApprovalLineRow,
  BriefingData,
  Category,
  ClosingSummaryData,
  Day,
  Language,
  LedgerItem,
  Locale,
  ModelOutputSource,
  MoneyPathData,
  QuoteRef,
  Verdict,
} from '../model';
import type { Theme } from '../preferences';
import { strings } from '../strings';
import { BriefingPanel } from './BriefingPanel';
import { ClosingSummary, Footer } from './Closing';
import { Header } from './Header';
import { LedgerPanel } from './LedgerPanel';
import { MoneyPath } from './MoneyPath';
import { ProposalList, type ProposalItem } from './Proposals';

export interface DemoPageProps {
  locale: Locale;
  companyName: string;
  day: Day;
  finished: boolean;
  playing: boolean;
  /** A command is running or the demo plays by itself: actions wait. */
  busy?: boolean;
  /** The next day is being played. */
  working?: boolean;
  restarting?: boolean;
  /** The day could not be moved on, or the demo could not start. */
  dayError?: string;
  /** A Decision on a Proposal that has since left the list did not go through. */
  proposalsError?: string;
  takeBackError?: { category: Category; message: string };
  theme: Theme;
  languageHref: Record<Language, string>;
  moneyPath: MoneyPathData;
  briefing: BriefingData;
  approvalLine: readonly ApprovalLineRow[];
  cleanApprovalsToPromote: number;
  vatPercent: number;
  proposals: readonly ProposalItem[];
  ledger: readonly LedgerItem[];
  ledgerQuotes: readonly QuoteRef[];
  ledgerFilter: string;
  /** Present after the last Demo day. */
  closing?: ClosingSummaryData;
  source: ModelOutputSource;
  portfolioUrl: string;
  repoUrl?: string;
  /** Said politely to screen readers when it changes: the new day and what it brought. */
  announcement: string;

  onThemeChange: (theme: Theme) => void;
  onLanguageSelect?: (lang: Language) => void;
  onNextDay: () => void;
  onRestart: () => void;
  onTogglePlay: () => void;
  onDecide: (proposalId: string, verdict: Verdict) => void;
  onAgreedNetChange: (proposalId: string, netAmount: Amount | undefined) => void;
  onCheckEdit?: (proposalId: string, wording: { subject: string; body: string }) => void;
  onCancelEdit?: (proposalId: string) => void;
  onTakeBack: (category: Category) => void;
  onLedgerFilterChange: (filter: string) => void;
}

export function DemoPage(props: DemoPageProps) {
  const { locale } = props;
  const t = strings[locale.lang];
  return (
    <>
      <a className="skip-link" href="#proposals-region">
        {t.page.skipToProposals}
      </a>
      <Header
        locale={locale}
        companyName={props.companyName}
        day={props.day}
        finished={props.finished}
        playing={props.playing}
        showIntro={props.day === 0}
        busy={props.busy ?? false}
        working={props.working ?? false}
        restarting={props.restarting ?? false}
        {...(props.dayError ? { error: props.dayError } : {})}
        theme={props.theme}
        onThemeChange={props.onThemeChange}
        languageHref={props.languageHref}
        {...(props.onLanguageSelect ? { onLanguageSelect: props.onLanguageSelect } : {})}
        onNextDay={props.onNextDay}
        onRestart={props.onRestart}
        onTogglePlay={props.onTogglePlay}
      />
      {/* data-busy is for the browser checks, which wait for a command to finish. */}
      <main data-busy={props.busy ? 'true' : 'false'}>
        <MoneyPath locale={locale} data={props.moneyPath} />
        {props.closing ? <ClosingSummary locale={locale} data={props.closing} /> : null}
        <Workspace
          locale={locale}
          proposalCount={props.proposals.length}
          briefing={
            <BriefingPanel
              locale={locale}
              briefing={props.briefing}
              approvalLine={props.approvalLine}
              cleanApprovalsToPromote={props.cleanApprovalsToPromote}
              onTakeBack={props.onTakeBack}
              busy={props.busy ?? false}
              {...(props.takeBackError ? { takeBackError: props.takeBackError } : {})}
            />
          }
          proposals={
            <ProposalList
              locale={locale}
              items={props.proposals}
              vatPercent={props.vatPercent}
              cleanApprovalsToPromote={props.cleanApprovalsToPromote}
              busy={props.busy ?? false}
              finished={props.finished}
              {...(props.proposalsError ? { error: props.proposalsError } : {})}
              onDecide={props.onDecide}
              onAgreedNetChange={props.onAgreedNetChange}
              onNextDay={props.onNextDay}
              {...(props.onCheckEdit ? { onCheckEdit: props.onCheckEdit } : {})}
              {...(props.onCancelEdit ? { onCancelEdit: props.onCancelEdit } : {})}
            />
          }
          ledger={
            <LedgerPanel
              locale={locale}
              items={props.ledger}
              quotes={props.ledgerQuotes}
              filter={props.ledgerFilter}
              onFilterChange={props.onLedgerFilterChange}
            />
          }
        />
      </main>
      <Footer
        locale={locale}
        source={props.source}
        portfolioUrl={props.portfolioUrl}
        {...(props.repoUrl ? { repoUrl: props.repoUrl } : {})}
      />
      <LiveRegion message={props.announcement} />
    </>
  );
}

type RegionKey = 'proposals' | 'briefing' | 'ledger';

/**
 * The three regions. Side by side from 768px; under that, tabs in the order the plan gives
 * (waiting for you, briefing, ledger), with the waiting Proposals first.
 */
export function Workspace(props: {
  locale: Locale;
  proposalCount: number;
  briefing: ReactNode;
  proposals: ReactNode;
  ledger: ReactNode;
}) {
  const t = strings[props.locale.lang].tabs;
  const narrow = useMediaQuery('(max-width: 47.999em)');
  const [active, setActive] = useState<RegionKey>('proposals');
  const tabs = useRef<Record<RegionKey, HTMLButtonElement | null>>({ proposals: null, briefing: null, ledger: null });
  const order: RegionKey[] = ['proposals', 'briefing', 'ledger'];
  const label: Record<RegionKey, string> = { proposals: t.proposals, briefing: t.briefing, ledger: t.ledger };

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    const index = order.indexOf(active);
    const next =
      event.key === 'ArrowRight'
        ? order[(index + 1) % order.length]
        : event.key === 'ArrowLeft'
          ? order[(index + order.length - 1) % order.length]
          : event.key === 'Home'
            ? order[0]
            : event.key === 'End'
              ? order[order.length - 1]
              : undefined;
    if (!next) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  const region = (key: RegionKey, content: ReactNode) => (
    <section
      id={`${key}-region`}
      className={`region region--${key}`}
      aria-labelledby={narrow ? `${key}-tab` : `${key}-heading`}
      {...(narrow ? { role: 'tabpanel', hidden: active !== key, tabIndex: 0 } : {})}
    >
      {content}
    </section>
  );

  return (
    <div className="workspace-wrap">
      {narrow ? (
        <div className="tabs" role="tablist" aria-label={t.label}>
          {order.map((key) => (
            <button
              key={key}
              ref={(element) => {
                tabs.current[key] = element;
              }}
              id={`${key}-tab`}
              type="button"
              role="tab"
              className="tab"
              aria-selected={active === key}
              aria-controls={`${key}-region`}
              tabIndex={active === key ? 0 : -1}
              onClick={() => setActive(key)}
              onKeyDown={onTabKey}
            >
              {label[key]}
              {key === 'proposals' && props.proposalCount > 0 ? (
                <span className="tab__count num">{props.proposalCount}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="wrap workspace">
        {region('briefing', props.briefing)}
        {region('proposals', props.proposals)}
        {region('ledger', props.ledger)}
      </div>
    </div>
  );
}

export function LiveRegion({ message }: { message: string }) {
  return (
    <div className="vh" role="status" aria-live="polite">
      {message}
    </div>
  );
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}
