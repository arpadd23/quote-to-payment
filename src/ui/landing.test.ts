import { describe, expect, it } from 'vitest';
import {
  activeSection,
  backToTopShown,
  demoInView,
  headingPhrases,
  isAtBottom,
  isLandingTarget,
  readingLine,
  SECTION_IDS,
  type SectionBox,
} from './landing';

// Boxes as getBoundingClientRect gives them: px from the top of the viewport.
const page = (tops: number[]): SectionBox[] =>
  SECTION_IDS.map((id, index) => ({ id, top: tops[index] ?? 99999, bottom: tops[index + 1] ?? 99999 }));

const viewport = { line: 200, viewportHeight: 900, atBottom: false };

describe('the page sections', () => {
  it('are the seven of the page, in page order, with the English ids: Examples before the demo, Contact last', () => {
    expect(SECTION_IDS).toEqual(['problem', 'how-it-works', 'examples', 'demo', 'alternatives', 'why-us', 'contact']);
  });

  it('are the in-page targets the navigation handles, with the top of the page; other hashes are not', () => {
    for (const id of [...SECTION_IDS, 'top']) expect(isLandingTarget(id), id).toBe(true);
    for (const id of ['proposals-region', 'closing', '', 'Problem', 'solution', 'getting-started']) expect(isLandingTarget(id), id).toBe(false);
  });
});

describe('the active section', () => {
  it('is none while the visitor is still above the first section', () => {
    expect(activeSection(page([700, 1500, 2200, 3000, 6000, 7000, 7600]), viewport)).toBeNull();
  });

  it('is the last section whose top has passed the reading line', () => {
    expect(activeSection(page([-900, 150, 900, 2000, 4000, 5000, 5600]), viewport)).toBe('how-it-works');
    expect(activeSection(page([-900, 201, 900, 2000, 4000, 5000, 5600]), viewport)).toBe('problem');
  });

  it('is the section a link just scrolled to, its top a little under the bar', () => {
    // The nav ends at 64px; scroll-margin leaves the section's top at 72.
    expect(activeSection(page([-5000, -4000, -2000, -1200, 72, 1000, 1600]), viewport)).toBe('alternatives');
  });

  it('stays the last one passed while the visitor reads the footer below the last section', () => {
    const boxes = page([-6000, -5000, -3000, -2000, -1200, -700, -300]);
    expect(activeSection(boxes, { ...viewport, atBottom: false })).toBe('contact');
  });

  it('at the very bottom, is the section the visitor asked for when it is in view, even if it cannot reach the line', () => {
    // why-us and contact both fit on the last screen, so why-us cannot scroll up to the line.
    const boxes = page([-6000, -5000, -3000, -2000, -900, 300, 650]);
    expect(activeSection(boxes, { ...viewport, atBottom: true, requested: 'why-us' })).toBe('why-us');
  });

  it('at the very bottom, without a request in view, is the last section, which could not otherwise become active', () => {
    const boxes = page([-6000, -5000, -3000, -2000, -900, 300, 650]);
    expect(activeSection(boxes, { ...viewport, atBottom: true })).toBe('contact');
    expect(activeSection(boxes, { ...viewport, atBottom: true, requested: 'problem' })).toBe('contact');
  });
});

describe('the reading line and the end of the page', () => {
  it('puts the reading line a fifth of the screen under the bar', () => {
    expect(readingLine(64, 900)).toBe(244);
    expect(readingLine(120, 844)).toBeCloseTo(288.8);
  });

  it('counts the page as scrolled to its end within two pixels of rounding', () => {
    expect(isAtBottom(4100, 900, 5000)).toBe(true);
    expect(isAtBottom(4098, 900, 5000)).toBe(true);
    expect(isAtBottom(4097, 900, 5000)).toBe(false);
  });
});

describe('the back-to-top button', () => {
  it('is hidden on the first screen and shown once the visitor has scrolled about one screen down', () => {
    expect(backToTopShown(0, 900)).toBe(false);
    expect(backToTopShown(899, 900)).toBe(false);
    expect(backToTopShown(900, 900)).toBe(true);
    expect(backToTopShown(5000, 844)).toBe(true);
  });
});

describe('whether the demo is on screen', () => {
  it('is true while any part of the demo section is between the bar and the bottom of the screen', () => {
    expect(demoInView({ top: 1200, bottom: 4000 }, { navBottom: 64, viewportHeight: 900 })).toBe(false);
    expect(demoInView({ top: 899, bottom: 4000 }, { navBottom: 64, viewportHeight: 900 })).toBe(true);
    expect(demoInView({ top: -2000, bottom: 300 }, { navBottom: 64, viewportHeight: 900 })).toBe(true);
    expect(demoInView({ top: -3000, bottom: 64 }, { navBottom: 64, viewportHeight: 900 })).toBe(false);
  });
});

describe('a display heading set for line breaking', () => {
  // A no-break space, written as _ in the expected text.
  const glued = (text: string) => text.split('_').join(String.fromCharCode(160));

  it('keeps each article with the word after it, so no line of a heading ends in one', () => {
    expect(headingPhrases('A program számol, az MI fogalmaz, te döntesz.')).toEqual([glued('A_program számol, az_MI fogalmaz, te döntesz.')]);
    expect(headingPhrases('The program counts, the AI writes, you decide.')).toEqual([glued('The_program counts, the_AI writes, you decide.')]);
    expect(headingPhrases('Az árajánlat nem vész el, a lejárt számla nem marad szó nélkül.')).toEqual([
      glued('Az_árajánlat nem vész el, a_lejárt számla nem marad szó nélkül.'),
    ]);
  });

  it('splits a heading into its sentences, so a line breaks between them first', () => {
    expect(headingPhrases('No quote slips away. No overdue invoice goes unchased.')).toEqual(['No quote slips away.', 'No overdue invoice goes unchased.']);
    expect(headingPhrases('The quote goes out. Then silence.')).toEqual([glued('The_quote goes out.'), 'Then silence.']);
  });

  it('leaves a word that only ends like an article alone, and does not split at a Hungarian ordinal', () => {
    expect(headingPhrases('Az ügyfél válasza számít.')).toEqual([glued('Az_ügyfél válasza számít.')]);
    expect(headingPhrases('A 2. napon jön az első.')).toEqual([glued('A_2. napon jön az_első.')]);
    expect(headingPhrases('Miért ezt válaszd?')).toEqual(['Miért ezt válaszd?']);
  });
});
