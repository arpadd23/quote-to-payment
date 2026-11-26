// The whole page: the sticky navigation bar, the sections around the demo, the demo in its
// section, the footer, and the back-to-top button. The same component writes the static HTML
// at build time (interactive: false) and runs the page; only the running page measures where
// the visitor is and handles the in-page links.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  activeSection,
  backToTopShown,
  demoInView,
  isAtBottom,
  isLandingTarget,
  readingLine,
  SECTION_IDS,
  TOP_ID,
  type LandingTarget,
  type SectionBox,
  type SectionId,
} from '../landing';
import type { Language, ModelOutputSource } from '../model';
import type { Theme } from '../preferences';
import { strings } from '../strings';
import { Footer } from './Closing';
import {
  AlternativesSection,
  DemoSection,
  GettingStartedSection,
  Hero,
  HowSection,
  ProblemSection,
  SolutionSection,
  WhyUsSection,
} from './Landing';
import { BackToTop, SiteHeader } from './SiteNav';

export interface LandingPageProps {
  lang: Language;
  /**
   * False for the static HTML written at build time, which a visitor without JavaScript reads:
   * no skip link (its target is the running demo) and no back-to-top button (it needs the
   * scroll position). The section links work either way.
   */
  interactive: boolean;
  languageHref: Readonly<Record<Language, string>>;
  /** The theme switch, which needs JavaScript. */
  theme?: { value: Theme; onChange: (theme: Theme) => void };
  /** What sits in the demo's section: the running demo, or the sentence that it needs JavaScript. */
  demo: ReactNode;
  /** The demo has rendered, so the page has its full height. */
  demoReady?: boolean;
  source: ModelOutputSource;
  portfolioUrl: string;
  /** Absent until the repo is public. */
  repoUrl?: string;
}

export function LandingPage(props: LandingPageProps) {
  const { lang } = props;
  const t = strings[lang];
  const position = usePagePosition(props.interactive);
  useInPageLinks(props.interactive, position.request);
  useArrivalHash(props.interactive && props.demoReady === true);
  return (
    <>
      {props.interactive ? (
        <a className="skip-link" href="#proposals-region">
          {t.page.skipToProposals}
        </a>
      ) : null}
      <SiteHeader lang={lang} active={position.active} languageHref={props.languageHref} {...(props.theme ? { theme: props.theme } : {})} />
      <main>
        <Hero lang={lang} />
        <ProblemSection lang={lang} />
        <SolutionSection lang={lang} />
        <HowSection lang={lang} />
        <DemoSection lang={lang}>{props.demo}</DemoSection>
        <AlternativesSection lang={lang} {...(props.repoUrl ? { repoUrl: props.repoUrl } : {})} />
        <WhyUsSection lang={lang} />
        <GettingStartedSection lang={lang} contactUrl={props.portfolioUrl} />
      </main>
      <Footer
        locale={{ lang }}
        source={props.source}
        portfolioUrl={props.portfolioUrl}
        {...(props.repoUrl ? { repoUrl: props.repoUrl } : {})}
      />
      {props.interactive ? <BackToTop lang={lang} shown={position.backToTop} /> : null}
    </>
  );
}

interface PagePosition {
  active: SectionId | null;
  backToTop: boolean;
  /** Remembers the section a link asked for, which wins at the very bottom of the page. */
  request: (id: SectionId | undefined) => void;
}

/**
 * Where the visitor is, measured on scroll and on any change of the page's size: the section
 * being read, whether the back-to-top button shows, and whether the demo is on screen (as
 * `data-demo-view` on <html>, which the phone's bottom bar follows). Also keeps `--nav-h`, the
 * bar's height, for the stylesheet's scroll margins.
 */
function usePagePosition(enabled: boolean): PagePosition {
  const [active, setActive] = useState<SectionId | null>(null);
  const [backToTop, setBackToTop] = useState(false);
  const requested = useRef<SectionId | undefined>(undefined);
  const measureRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!enabled) return;
    const initial = window.location.hash.slice(1);
    if (isLandingTarget(initial) && initial !== TOP_ID) requested.current = initial;
    const root = document.documentElement;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const nav = document.querySelector<HTMLElement>('.site-header');
      const navBox = nav?.getBoundingClientRect();
      const navBottom = navBox?.bottom ?? 0;
      const viewportHeight = window.innerHeight;
      if (navBox) root.style.setProperty('--nav-h', `${Math.round(navBox.height)}px`);
      const boxes: SectionBox[] = SECTION_IDS.flatMap((id) => {
        const box = document.getElementById(id)?.getBoundingClientRect();
        return box ? [{ id, top: box.top, bottom: box.bottom }] : [];
      });
      setActive(
        activeSection(boxes, {
          line: readingLine(navBottom, viewportHeight),
          viewportHeight,
          atBottom: isAtBottom(window.scrollY, viewportHeight, root.scrollHeight),
          ...(requested.current ? { requested: requested.current } : {}),
        }),
      );
      setBackToTop(backToTopShown(window.scrollY, viewportHeight));
      const demo = boxes.find((box) => box.id === 'demo');
      root.dataset['demoView'] = demo && demoInView(demo, { navBottom, viewportHeight }) ? 'in' : 'out';
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(measure);
    };
    // The visitor scrolling by themselves ends what a link asked for.
    const forget = (event: Event) => {
      if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return;
      requested.current = undefined;
    };
    measureRef.current = measure;
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('wheel', forget, { passive: true });
    window.addEventListener('touchmove', forget, { passive: true });
    window.addEventListener('keydown', forget);
    const resized = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    resized?.observe(document.body);
    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('wheel', forget);
      window.removeEventListener('touchmove', forget);
      window.removeEventListener('keydown', forget);
      resized?.disconnect();
      delete root.dataset['demoView'];
    };
  }, [enabled]);

  return {
    active,
    backToTop,
    request: (id) => {
      requested.current = id;
      measureRef.current();
    },
  };
}

const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The in-page links (navigation, brand, hero buttons, back to top): a smooth scroll, instant
 * under reduced motion; the address shows the section; focus moves to the section's heading,
 * so the next Tab continues from there. Without JavaScript the same links jump natively.
 */
function useInPageLinks(enabled: boolean, request: (id: SectionId | undefined) => void) {
  const requestRef = useRef(request);
  requestRef.current = request;
  useEffect(() => {
    if (!enabled) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      const id = link?.getAttribute('href')?.slice(1) ?? '';
      if (!isLandingTarget(id)) return;
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      goTo(target, id, prefersReducedMotion() ? 'auto' : 'smooth');
      requestRef.current(id === TOP_ID ? undefined : id);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [enabled]);
}

function goTo(target: HTMLElement, id: LandingTarget, behavior: ScrollBehavior) {
  if (id === TOP_ID) window.scrollTo({ top: 0, behavior });
  else target.scrollIntoView({ block: 'start', behavior });
  if (window.location.hash !== `#${id}`) window.history.pushState(null, '', `#${id}`);
  target.querySelector<HTMLElement>('[data-section-heading]')?.focus({ preventScroll: true });
}

/**
 * A visitor who arrives at a section's address (en.html#alternatives) lands there from the
 * static HTML; once the demo has rendered above it, the page is taller, so they are put back.
 */
function useArrivalHash(ready: boolean) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    const id = window.location.hash.slice(1);
    if (isLandingTarget(id) && id !== TOP_ID) document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [ready]);
}
