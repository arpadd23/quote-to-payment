// The page around the demo: its sections, in order, and the decisions the navigation makes
// from where they are on screen. Pure: the boxes come in as numbers, so the same rules run in
// a test and in the browser.

/** The page's sections, in page order. One id set for both languages (docs/landing-copy.md). */
export const SECTION_IDS = ['problem', 'how-it-works', 'examples', 'demo', 'alternatives', 'why-us', 'contact'] as const;

export type SectionId = (typeof SECTION_IDS)[number];

/** The hero, where the brand link and the back-to-top button go. */
export const TOP_ID = 'top';

export type LandingTarget = SectionId | typeof TOP_ID;

/** Whether an in-page link's target is one the page's navigation handles. */
export function isLandingTarget(id: string): id is LandingTarget {
  return id === TOP_ID || (SECTION_IDS as readonly string[]).includes(id);
}

/**
 * Where the problem section's two figures come from, in the order of the copy's figures
 * (docs/research/alternatives-2026-11.md, sources 52 and 48). Plain links: nothing is fetched.
 */
export const FIGURE_SOURCES = [
  'https://atradius.de/newsroom/reports/b2b-payment-practices-trends-in-hungary-2026',
  'https://www.intrum.com/insights/guides-and-articles/international-debt-recovery-what-businesses-need-to-know/',
] as const;

/** The full list of the comparison's sources, inside the repo; linked only once the repo is public. */
export const ALTERNATIVES_DOC = 'blob/main/docs/research/alternatives-2026-11.md';

const NO_BREAK_SPACE = String.fromCharCode(160);

/** An article (Hungarian a, az; English a, an, the) as a word of its own, with the space after it. */
const ARTICLE = /(^|\s)(a|az|an|the) /giu;

/** The space between two sentences: after their end mark, before a capital. */
const SENTENCE_GAP = /(?<=[.!?]) (?=\p{Lu})/u;

/**
 * A display heading's text set for line breaking: each sentence a phrase of its own, so a
 * long heading breaks between its sentences first, and every article joined to the word after
 * it by a no-break space, so no line ends in "az" or "the". Only the spaces change.
 */
export function headingPhrases(text: string): string[] {
  return text
    .split(SENTENCE_GAP)
    .map((sentence) => sentence.replace(ARTICLE, (_match, before: string, article: string) => `${before}${article}${NO_BREAK_SPACE}`));
}

/** A section whose top is above this line (px from the top of the viewport) is being read. */
export function readingLine(navBottom: number, viewportHeight: number): number {
  return navBottom + viewportHeight * 0.2;
}

/** Whether the page is scrolled to its end (within a pixel or two of rounding). */
export function isAtBottom(scrollY: number, viewportHeight: number, scrollHeight: number): boolean {
  return scrollY + viewportHeight >= scrollHeight - 2;
}

/** Where a section is on screen, as getBoundingClientRect says: px from the top of the viewport. */
export interface SectionBox {
  id: SectionId;
  top: number;
  bottom: number;
}

export interface ReadingPosition {
  /** A section whose top has passed this line (px from the top of the viewport) is being read. */
  line: number;
  viewportHeight: number;
  /** The page cannot scroll further down. */
  atBottom: boolean;
  /** The section the visitor last asked for with a link, if any. */
  requested?: SectionId;
}

/**
 * The section the visitor is reading, for aria-current in the navigation: the last one whose
 * top has passed the reading line, or none above the first. At the very bottom of the page a
 * short last section can never reach the line, so there the section the visitor asked for wins
 * while it is in view, and otherwise the last section does.
 */
export function activeSection(boxes: readonly SectionBox[], position: ReadingPosition): SectionId | null {
  const inView = (box: SectionBox) => box.top < position.viewportHeight && box.bottom > 0;
  if (position.atBottom) {
    const requested = boxes.find((box) => box.id === position.requested);
    if (requested && inView(requested)) return requested.id;
    const last = boxes[boxes.length - 1];
    if (last && inView(last)) return last.id;
  }
  let active: SectionId | null = null;
  for (const box of boxes) if (box.top <= position.line) active = box.id;
  return active;
}

/** The back-to-top button shows once the visitor has scrolled about one screen down. */
export function backToTopShown(scrollY: number, viewportHeight: number): boolean {
  return scrollY >= viewportHeight;
}

/** Whether any part of the demo section is on screen below the sticky bar. */
export function demoInView(box: { top: number; bottom: number }, screen: { navBottom: number; viewportHeight: number }): boolean {
  return box.top < screen.viewportHeight && box.bottom > screen.navBottom;
}
