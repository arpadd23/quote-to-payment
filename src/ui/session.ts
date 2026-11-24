// The running demo, outside React: the visitor's commands, one at a time, and the page state
// after each. Every command that fails is caught and turned into a calm message next to what
// the visitor did; the engine's state is read back afresh after every command, so whatever
// happened, the page shows the Ledger as it is.

import type { Amounts, Category, Decision, WordingCheck, WordingProblem } from '../core/index';
import { cast as defaultCast } from '../demo/cast';
import type { Cast } from '../demo/cast';
import { DEMO_LAST_DAY, type Demo } from '../demo/driver';
import { pageData, type PageData } from './adapter';
import { formatDayLabel } from './format';
import type { Language, ModelOutputSource, Verdict } from './model';
import { fill, mono, plainText } from './rich';
import { strings } from './strings';

/** About one day per 1.5 seconds: the Cast decides, a pause, the next day, a longer pause. */
export const AUTOPLAY_PAUSE_AFTER_DECIDING_MS = 450;
export const AUTOPLAY_PAUSE_AFTER_DAY_MS = 1050;

export interface SessionOptions {
  lang: Language;
  /** Starts a fresh demo; called again on every restart. */
  start: () => Promise<Demo>;
  /** Where the Readings and Wordings come from, for the captions and the footer. */
  source: ModelOutputSource;
  cast?: Cast;
  lastDay?: number;
  /** How autoplay waits between steps; tests pass one they control. */
  wait: (ms: number) => Promise<void>;
}

export type Busy = 'starting' | 'next-day' | 'decide' | 'take-back' | 'restart';

export interface Refusal {
  problem: WordingProblem;
  /** True when the visitor pressed send; false for the check made while typing. */
  onSubmit: boolean;
}

export interface SessionState {
  phase: 'starting' | 'ready' | 'failed';
  page?: PageData | undefined;
  busy: Busy | null;
  /** The Proposal or Category a running command is about. */
  busyTarget?: string | undefined;
  playing: boolean;
  /** The last command that did not go through: a Proposal id, `category:<name>`, `day` or `start`. */
  error?: { target: string; message: string } | undefined;
  refusals: Readonly<Record<string, Refusal>>;
  /** The engine's Amounts for the agreed net Amount typed on each reply Proposal. */
  agreed: Readonly<Record<string, Amounts>>;
  /** Said politely to screen readers: the new day and what it brought. */
  announcement: string;
  /** Goes up by one on every restart, so the page can drop what it kept for the old run. */
  run: number;
}

export interface Session {
  state(): SessionState;
  subscribe(listener: () => void): () => void;
  /** Starts the first run; calling it again returns the same start. Use restart() to begin anew. */
  start(): Promise<void>;
  nextDay(): Promise<void>;
  decide(proposalId: string, verdict: Verdict): Promise<void>;
  /** Runs the Number guard on an edit being typed; records nothing. */
  checkEdit(proposalId: string, edited: { subject: string; body: string }): void;
  clearRefusal(proposalId: string): void;
  previewAgreed(proposalId: string, netAmount: number | undefined): void;
  takeBack(category: Category): Promise<void>;
  restart(): Promise<void>;
  togglePlay(): void;
  /** Resolves once no command and no autoplay is running. */
  idle(): Promise<void>;
}

export function createSession(options: SessionOptions): Session {
  const theCast = options.cast ?? defaultCast;
  const lastDay = options.lastDay ?? DEMO_LAST_DAY;
  const t = strings[options.lang];
  const listeners = new Set<() => void>();
  let demo: Demo | undefined;
  let seenThrough = 0;
  let state: SessionState = { phase: 'starting', busy: 'starting', playing: false, refusals: {}, agreed: {}, announcement: '', run: 0 };
  let playLoop: Promise<void> = Promise.resolve();
  let firstStart: Promise<void> | undefined;

  function set(next: Partial<SessionState>) {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  }

  function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
    const copy = { ...record };
    delete copy[key];
    return copy;
  }

  function freshPage(): PageData | undefined {
    if (!demo) return undefined;
    const { engine } = demo;
    const view = engine.view();
    return pageData({
      lang: options.lang,
      view,
      ledger: engine.ledger(),
      briefing: engine.briefing(view.day),
      demoTotals: engine.totals(0, view.day),
      rules: engine.rules(),
      cast: theCast,
      source: options.source,
      lastDay,
      seenThrough,
    });
  }

  function announceDay(page: PageData): string {
    const day = mono(formatDayLabel(page.day, options.lang));
    const n = page.newProposalIds.length;
    const said = plainText(fill(t.announce.dayStarted(n), { day, n: mono(String(n)) }));
    return page.finished ? `${said} ${t.header.finished}` : said;
  }

  /** One command at a time; a second one while another runs is ignored, not queued. */
  async function command(busy: Busy, target: string, errorTarget: string, run: () => Promise<void>): Promise<boolean> {
    if (state.busy !== null || !demo) return false;
    set({ busy, busyTarget: target });
    try {
      await run();
      const page = freshPage();
      set({ busy: null, busyTarget: undefined, ...(page ? { page } : {}), error: undefined });
      return true;
    } catch {
      const message = errorTarget === 'day' ? t.errors.day : t.errors.command;
      const page = freshPage();
      set({ busy: null, busyTarget: undefined, ...(page ? { page } : {}), error: { target: errorTarget, message }, playing: false });
      return false;
    }
  }

  async function playOneDay(current: Demo): Promise<void> {
    seenThrough = current.engine.ledger().length;
    await current.nextDay();
  }

  async function start(): Promise<void> {
    set({ phase: 'starting', busy: 'starting' });
    try {
      demo = await options.start();
      seenThrough = 0;
      const page = freshPage();
      set({
        phase: 'ready',
        busy: null,
        busyTarget: undefined,
        ...(page ? { page, announcement: announceDay(page) } : {}),
        error: undefined,
        refusals: {},
        agreed: {},
      });
    } catch {
      demo = undefined;
      set({ phase: 'failed', busy: null, error: { target: 'start', message: t.errors.start } });
    }
  }

  async function nextDay(): Promise<void> {
    const current = demo;
    if (!current || current.isOver() || state.playing) return;
    const ok = await command('next-day', 'day', 'day', () => playOneDay(current));
    if (ok && state.page) set({ announcement: announceDay(state.page) });
  }

  async function decide(proposalId: string, verdict: Verdict): Promise<void> {
    const current = demo;
    if (!current || state.busy !== null || state.playing) return;
    if (verdict.kind === 'send' && verdict.edited !== undefined) {
      let check: WordingCheck;
      try {
        check = current.engine.checkEdit(proposalId, verdict.edited);
      } catch {
        check = { ok: true };
      }
      if (!check.ok) {
        set({ refusals: { ...state.refusals, [proposalId]: { problem: check.problem, onSubmit: true } } });
        return;
      }
    }
    const decided = await command('decide', proposalId, proposalId, () => current.engine.decide(proposalId, verdict as Decision));
    if (decided) set({ refusals: without(state.refusals, proposalId), agreed: without(state.agreed, proposalId) });
  }

  function checkEdit(proposalId: string, edited: { subject: string; body: string }): void {
    if (!demo) return;
    let check: WordingCheck;
    try {
      check = demo.engine.checkEdit(proposalId, edited);
    } catch {
      // The Proposal is no longer waiting; submitting will say so.
      return;
    }
    set({
      refusals: check.ok
        ? without(state.refusals, proposalId)
        : { ...state.refusals, [proposalId]: { problem: check.problem, onSubmit: false } },
    });
  }

  function previewAgreed(proposalId: string, netAmount: number | undefined): void {
    if (!demo) return;
    if (netAmount === undefined) {
      set({ agreed: without(state.agreed, proposalId) });
      return;
    }
    try {
      set({ agreed: { ...state.agreed, [proposalId]: demo.engine.previewAmounts(netAmount) } });
    } catch {
      set({ agreed: without(state.agreed, proposalId) });
    }
  }

  async function takeBack(category: Category): Promise<void> {
    const current = demo;
    if (!current || state.playing) return;
    await command('take-back', `category:${category}`, `category:${category}`, () => current.engine.demote(category));
  }

  async function settle(): Promise<void> {
    // A command in flight finishes first: the old engine is simply dropped after it.
    while (state.busy !== null && state.busy !== 'restart' && state.busy !== 'starting') {
      await new Promise<void>((resolve) => {
        const stop = subscribe(() => {
          stop();
          resolve();
        });
      });
    }
  }

  async function restart(): Promise<void> {
    if (state.busy === 'restart' || state.busy === 'starting') return;
    set({ playing: false });
    await settle();
    await playLoop;
    set({ busy: 'restart', run: state.run + 1 });
    await start();
  }

  function togglePlay(): void {
    if (state.playing) {
      set({ playing: false });
      return;
    }
    if (!demo || demo.isOver() || state.busy !== null) return;
    set({ playing: true, error: undefined });
    playLoop = autoplay();
  }

  async function autoplay(): Promise<void> {
    while (state.playing && demo && !demo.isOver()) {
      const current = demo;
      const decided = await command('decide', '', 'day', () => current.decideAsCast());
      if (!decided || !state.playing) break;
      await options.wait(AUTOPLAY_PAUSE_AFTER_DECIDING_MS);
      if (!state.playing || demo !== current) break;
      const played = await command('next-day', 'day', 'day', () => playOneDay(current));
      if (!played) break;
      if (state.page) set({ announcement: announceDay(state.page) });
      if (current.isOver() || !state.playing) break;
      await options.wait(AUTOPLAY_PAUSE_AFTER_DAY_MS);
    }
    if (state.playing) set({ playing: false });
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  async function idle(): Promise<void> {
    await playLoop;
    await settle();
  }

  return {
    state: () => state,
    subscribe,
    // The first start is shared: a second call (React runs effects twice in development) waits for it.
    start: () => (firstStart ??= start()),
    nextDay,
    decide,
    checkEdit,
    clearRefusal: (proposalId) => set({ refusals: without(state.refusals, proposalId) }),
    previewAgreed,
    takeBack,
    restart,
    togglePlay,
    idle,
  };
}
