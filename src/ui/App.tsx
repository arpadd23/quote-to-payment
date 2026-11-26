// The demo page, wired: the session runs the engine and the driver, the adapter turns what
// they say into props, and this component only routes the visitor's actions and keeps their
// place on the page (focus) when the thing they pressed goes away.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { startDemo } from '../demo/driver';
import type { ProposalItem } from './components/Proposals';
import { DemoPage } from './components/DemoPage';
import { LandingPage } from './components/LandingPage';
import { InlineError } from './components/Proposals';
import { ALL_QUOTES } from './ledger-view';
import type { Category, Language, Verdict } from './model';
import { chooseModel } from './model-source';
import { applyTheme, browserStorage, readTheme, saveTheme, type Theme } from './preferences';
import { createSession, type Session } from './session';
import { LANGUAGE_HREF, PORTFOLIO_URL } from './site';
import { strings } from './strings';

type FocusAfter =
  | { kind: 'proposal'; id: string; index: number }
  /** `afterRun`: wait for the run after this one (a restart replaces the whole page). */
  | { kind: 'primary'; afterRun?: number }
  | { kind: 'approval' };

function browserSession(lang: Language): Session {
  const { source } = chooseModel(lang);
  return createSession({
    lang,
    // A fresh Model per run, so a recording replays from its start.
    start: () => startDemo({ model: chooseModel(lang).model, language: lang }),
    source,
    wait: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
  });
}

export function App({ lang }: { lang: Language }) {
  const session = useMemo(() => browserSession(lang), [lang]);
  const source = useMemo(() => chooseModel(lang).source, [lang]);
  const state = useSyncExternalStore(session.subscribe, session.state, session.state);
  const [theme, setTheme] = useState<Theme>(() => readTheme(browserStorage()));
  const [filter, setFilter] = useState(ALL_QUOTES);
  const focusAfter = useRef<FocusAfter | null>(null);
  const t = strings[lang];

  useEffect(() => {
    void session.start();
  }, [session]);

  // When what the visitor pressed has gone (a decided Proposal, a button the next state
  // replaces), focus goes somewhere sensible instead of falling back to the page body.
  useLayoutEffect(() => {
    const wanted = focusAfter.current;
    if (!wanted || state.busy !== null || state.playing || state.phase !== 'ready') return;
    if (wanted.kind === 'primary' && wanted.afterRun !== undefined && state.run <= wanted.afterRun) return;
    focusAfter.current = null;
    const lost = () => document.activeElement === null || document.activeElement === document.body;
    if (wanted.kind === 'proposal') {
      const cards = [...document.querySelectorAll<HTMLElement>('.proposal-list > li:not(.is-leaving) > [data-proposal]')];
      const same = cards.find((card) => card.dataset['proposal'] === wanted.id);
      if (same) {
        // The Decision did not go through; the visitor stays where they were.
        if (lost()) same.focus();
        return;
      }
      const next = cards[Math.min(wanted.index, cards.length - 1)] ?? document.getElementById('proposals-heading');
      next?.focus();
      return;
    }
    if (!lost()) return;
    if (wanted.kind === 'approval') document.getElementById('approval-line')?.focus();
    else document.querySelector<HTMLElement>('.header__primary .btn')?.focus();
  });

  const page = state.page;
  const around = (demo: ReactNode) => (
    <LandingPage
      lang={lang}
      interactive
      languageHref={LANGUAGE_HREF}
      theme={{
        value: theme,
        onChange: (next) => {
          setTheme(next);
          applyTheme(next);
          saveTheme(browserStorage(), next);
        },
      }}
      demo={demo}
      demoReady={page !== null}
      source={source}
      portfolioUrl={PORTFOLIO_URL}
    />
  );
  if (!page) {
    return around(
      <div className="wrap boot">
        {state.phase === 'failed' ? (
          <>
            <InlineError message={t.errors.start} />
            <button type="button" className="btn btn--primary" onClick={() => void session.restart()}>
              {t.errors.startRetry}
            </button>
          </>
        ) : (
          <p className="boot__loading" role="status">
            {t.page.loading}
          </p>
        )}
      </div>,
    );
  }

  const error = state.error;
  const proposalIds = new Set(page.proposals.map((p) => p.id));
  const items: ProposalItem[] = page.proposals.map((data) => {
    const refusal = state.refusals[data.id];
    const agreed = state.agreed[data.id];
    return {
      data,
      isNew: page.newProposalIds.includes(data.id),
      ...(refusal ? { refusal } : {}),
      ...(agreed ? { agreed } : {}),
      ...(error?.target === data.id ? { error: error.message } : {}),
    };
  });
  const takeBackError =
    error?.target.startsWith('category:') === true
      ? { category: error.target.slice('category:'.length) as Category, message: error.message }
      : undefined;
  const proposalsError =
    error && error.target !== 'day' && error.target !== 'start' && !takeBackError && !proposalIds.has(error.target)
      ? error.message
      : undefined;
  const dayError = error && (error.target === 'day' || error.target === 'start') ? error.message : undefined;
  const busy = state.busy !== null || state.playing;

  function decide(proposalId: string, verdict: Verdict) {
    focusAfter.current = { kind: 'proposal', id: proposalId, index: page?.proposals.findIndex((p) => p.id === proposalId) ?? 0 };
    void session.decide(proposalId, verdict);
  }

  return around(
    <DemoPage
      key={state.run}
      locale={page.locale}
      companyName={page.companyName}
      day={page.day}
      finished={page.finished}
      playing={state.playing}
      busy={busy}
      working={state.busy === 'next-day'}
      restarting={state.busy === 'restart' || state.busy === 'starting'}
      {...(dayError ? { dayError } : {})}
      {...(proposalsError ? { proposalsError } : {})}
      {...(takeBackError ? { takeBackError } : {})}
      moneyPath={page.moneyPath}
      briefing={page.briefing}
      approvalLine={page.approvalLine}
      cleanApprovalsToPromote={page.cleanApprovalsToPromote}
      vatPercent={page.vatPercent}
      proposals={items}
      ledger={page.ledger}
      ledgerQuotes={page.ledgerQuotes}
      ledgerFilter={filter}
      {...(page.closing ? { closing: page.closing } : {})}
      announcement={state.announcement}
      onNextDay={() => {
        focusAfter.current = { kind: 'primary' };
        void session.nextDay();
      }}
      onRestart={() => {
        focusAfter.current = { kind: 'primary', afterRun: state.run };
        void session.restart();
      }}
      onTogglePlay={() => {
        focusAfter.current = { kind: 'primary' };
        session.togglePlay();
      }}
      onDecide={decide}
      onAgreedNetChange={(proposalId, net) => session.previewAgreed(proposalId, net)}
      onCheckEdit={(proposalId, wording) => session.checkEdit(proposalId, wording)}
      onCancelEdit={(proposalId) => session.clearRefusal(proposalId)}
      onTakeBack={(category: Category) => {
        focusAfter.current = { kind: 'approval' };
        void session.takeBack(category);
      }}
      onLedgerFilterChange={setFilter}
    />
  );
}
