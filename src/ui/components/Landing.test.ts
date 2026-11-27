// The sections around the demo, rendered to HTML the way the build writes the static page.
// No DOM here: the markup is read as text, which is also what a visitor without JavaScript gets.

import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FIGURE_SOURCES, SECTION_IDS } from '../landing';
import type { Language } from '../model';
import { strings } from '../strings';
import { ComparisonTable } from './Landing';
import { LandingPage } from './LandingPage';
import { BackToTop, SiteHeader } from './SiteNav';

const LANGS: Language[] = ['hu', 'en'];
const HREF = { hu: 'index.html', en: 'en.html' };

/** Text as renderToStaticMarkup escapes it. */
function escaped(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

function count(markup: string, pattern: RegExp): number {
  return [...markup.matchAll(new RegExp(pattern.source, 'g'))].length;
}

/** Every string under a node, with its path. */
function leaves(node: unknown, path = ''): { path: string; text: string }[] {
  if (typeof node === 'string') return [{ path, text: node }];
  if (typeof node === 'object' && node !== null) {
    return Object.entries(node).flatMap(([key, value]) => leaves(value, path ? `${path}.${key}` : key));
  }
  return [];
}

function page(lang: Language, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    h(LandingPage, {
      lang,
      interactive: true,
      languageHref: HREF,
      portfolioUrl: 'https://example.test/',
      source: { kind: 'cast-labels' },
      demo: h('div', { id: 'demo-placeholder' }, 'THE DEMO'),
      ...extra,
    }),
  );
}

describe('the navigation bar', () => {
  for (const lang of LANGS) {
    it(`${lang}: has the brand linking to the top, then one real link per section, in page order`, () => {
      const t = strings[lang].landing;
      const markup = renderToStaticMarkup(h(SiteHeader, { lang, active: null, languageHref: HREF }));
      expect(markup).toContain(`<a class="site-header__brand" href="#top">${escaped(t.brand)}</a>`);
      const links = [...markup.matchAll(/<a class="site-nav__link" href="#([a-z-]+)"[^>]*>([^<]+)<[/]a>/g)];
      expect(links.map((m) => m[1])).toEqual([...SECTION_IDS]);
      expect(links.map((m) => m[2])).toEqual(SECTION_IDS.map((id) => escaped(t.nav[id])));
      expect(markup).toContain(`aria-label="${escaped(t.navLabel)}"`);
      expect(markup).not.toContain('aria-current="location"');
    });
  }

  it('marks the active section, and only that one, with aria-current="location"', () => {
    const markup = renderToStaticMarkup(h(SiteHeader, { lang: 'hu', active: 'alternatives', languageHref: HREF }));
    expect(count(markup, /aria-current="location"/)).toBe(1);
    expect(markup).toMatch(/href="#alternatives" aria-current="location"/);
  });

  it('carries the language switch, and the theme switch only when it is given one (it needs JavaScript)', () => {
    const without = renderToStaticMarkup(h(SiteHeader, { lang: 'en', active: null, languageHref: HREF }));
    expect(without).toContain('class="lang-switch"');
    expect(without).toContain('href="index.html"');
    expect(without).not.toContain('theme-switch');
    const withTheme = renderToStaticMarkup(
      h(SiteHeader, { lang: 'en', active: null, languageHref: HREF, theme: { value: 'dark', onChange: () => undefined } }),
    );
    expect(withTheme).toContain('class="theme-switch"');
  });
});

describe('the back-to-top button', () => {
  it('links to the top with its label, and is hidden from view and from the tab order until shown', () => {
    const hidden = renderToStaticMarkup(h(BackToTop, { lang: 'hu', shown: false }));
    expect(hidden).toContain('href="#top"');
    expect(hidden).toContain('Vissza a tetejére');
    expect(hidden).toMatch(/hidden=""/);
    const shown = renderToStaticMarkup(h(BackToTop, { lang: 'en', shown: true }));
    expect(shown).toContain('Back to top');
    expect(shown).not.toMatch(/hidden=""/);
  });
});

describe('the page around the demo', () => {
  for (const lang of LANGS) {
    it(`${lang}: shows every string of the landing copy`, () => {
      const markup = page(lang);
      const t = strings[lang].landing;
      for (const leaf of leaves(t)) {
        // The sources line is a template; it is checked filled, below.
        if (leaf.path === 'alternatives.sources') continue;
        expect(markup, leaf.path).toContain(escaped(leaf.text));
      }
      const [before, after] = t.alternatives.sources.split('{docs}');
      expect(markup).toContain(escaped(`${before}${t.alternatives.sourcesDocs}${after}`));
    });

    it(`${lang}: has every section with its id, each named by a heading that can take focus`, () => {
      const markup = page(lang);
      const ids = [...markup.matchAll(/<section id="([a-z-]+)"/g)].map((m) => m[1]);
      expect(ids).toEqual(['top', ...SECTION_IDS]);
      for (const id of ['top', ...SECTION_IDS]) {
        const heading = new RegExp(`<h[12] id="${id}-heading"[^>]*tabindex="-1"[^>]*data-section-heading="true"`);
        expect(markup, id).toMatch(heading);
        expect(markup, id).toContain(`aria-labelledby="${id}-heading"`);
      }
      expect(count(markup, /<h1[ >]/)).toBe(1);
      expect(markup).toMatch(/<h1 id="top-heading"/);
    });
  }

  it('puts the demo inside its section, after the section’s heading, lead and hints', () => {
    const markup = page('hu');
    const section = markup.slice(markup.indexOf('<section id="demo"'), markup.indexOf('<section id="alternatives"'));
    expect(section).toContain('THE DEMO');
    expect(section.indexOf('Próbáld ki: te vagy a cégvezető.')).toBeLessThan(section.indexOf('THE DEMO'));
    expect(section.indexOf('3. nap:')).toBeLessThan(section.indexOf('THE DEMO'));
  });

  for (const lang of LANGS) {
    it(`${lang}: puts the customer-reply block in How it works, after the three columns and before the never list`, () => {
      const t = strings[lang].landing.how;
      const markup = page(lang);
      const section = markup.slice(markup.indexOf('<section id="how-it-works"'), markup.indexOf('<section id="demo"'));
      const title = section.indexOf(`<h3 class="point__title">${escaped(t.replies.title)}</h3>`);
      const body = section.indexOf(escaped(t.replies.body));
      expect(title).toBeGreaterThan(-1);
      expect(body).toBeGreaterThan(title);
      expect(title).toBeGreaterThan(section.indexOf(escaped(t.columns[2].body)));
      expect(body).toBeLessThan(section.indexOf(`<h3 class="never__heading">${escaped(t.neverHeading)}</h3>`));
    });

    it(`${lang}: shows all seven never-events in the never list, the approval of a won quote last`, () => {
      const markup = page(lang);
      const section = markup.slice(markup.indexOf('<section id="how-it-works"'), markup.indexOf('<section id="demo"'));
      const list = section.slice(section.indexOf('<ul class="never__list">'), section.indexOf('</ul>', section.indexOf('<ul class="never__list">')));
      const items = [...list.matchAll(/<li>([^<]*)<[/]li>/g)].map((m) => m[1]);
      expect(items).toHaveLength(7);
      const last = lang === 'hu' ? 'Egy ajánlat sem lesz megnyert munkatársi jóváhagyás nélkül.' : 'No quote is marked won without a staff member’s approval.';
      expect(items[6]).toBe(escaped(last));
    });
  }

  it('links the hero buttons, the why-us link and the contact button where the copy says', () => {
    const markup = page('en');
    expect(markup).toMatch(/<a class="btn btn--primary" href="#demo">Try the demo<[/]a>/);
    expect(markup).toMatch(/<a class="hero__secondary" href="#how-it-works">How does it work[?]<[/]a>/);
    expect(markup).toMatch(/<a [^>]*href="#demo"[^>]*>See it in the demo<[/]a>/);
    expect(markup).toMatch(/<a class="btn btn--primary" href="https:[/][/]example.test[/]">Get in touch on the portfolio site<[/]a>/);
  });

  it('links each problem figure to its source as a plain link, so nothing loads until it is clicked', () => {
    const markup = page('hu');
    for (const [index, figure] of strings.hu.landing.problem.figures.entries()) {
      expect(markup).toContain(`<a href="${FIGURE_SOURCES[index]}" rel="noreferrer">${escaped(figure.source)}</a>`);
    }
    expect(markup).not.toMatch(/<(img|iframe|script|link)[ >]/);
  });

  it('links the full sources list only when the repo is public', () => {
    const privateRepo = page('hu');
    expect(privateRepo).not.toContain('alternatives-2026-11.md');
    const publicRepo = page('hu', { repoUrl: 'https://github.com/example/repo' });
    expect(publicRepo).toContain(
      '<a href="https://github.com/example/repo/blob/main/docs/research/alternatives-2026-11.md">a projekt dokumentációjában</a>',
    );
  });

  it('has the skip link and the back-to-top button only on the running page, not in the static HTML', () => {
    expect(page('hu')).toContain('class="skip-link"');
    const still = page('hu', { interactive: false });
    expect(still).not.toContain('class="skip-link"');
    expect(still).not.toContain('back-to-top');
  });

  it('ends with the footer', () => {
    const markup = page('en');
    expect(markup.indexOf('<footer')).toBeGreaterThan(markup.indexOf('<section id="getting-started"'));
  });
});

describe('the comparison table', () => {
  for (const lang of LANGS) {
    it(`${lang}: is a real table with a caption and headers, every row and every cell of the copy`, () => {
      const t = strings[lang].landing.alternatives;
      const markup = renderToStaticMarkup(h(ComparisonTable, { lang }));
      const table = markup.slice(markup.indexOf('<table'), markup.indexOf('</table>'));
      expect(table).toContain(`<caption class="vh">${escaped(t.caption)}</caption>`);
      const columns = [...table.matchAll(/<th scope="col">([^<]*)<[/]th>/g)].map((m) => m[1]);
      expect(columns).toEqual([t.optionColumn, ...t.columns].map(escaped));
      expect(count(table, /<th scope="row"/)).toBe(6);
      const cells = [...table.matchAll(/<td>([^<]*)<[/]td>/g)].map((m) => m[1]);
      expect(cells).toEqual([...t.rows, t.ours].flatMap((row) => row.cells).map(escaped));
      for (const row of [...t.rows, t.ours]) {
        expect(table).toContain(escaped(row.name));
        expect(table).toContain(escaped(row.kind));
      }
    });

    it(`${lang}: marks this system's row as ours, last, with its own name in the heading cell`, () => {
      const t = strings[lang].landing.alternatives;
      const markup = renderToStaticMarkup(h(ComparisonTable, { lang }));
      const table = markup.slice(markup.indexOf('<table'), markup.indexOf('</table>'));
      const rows = [...table.matchAll(/<tr class="([^"]+)">/g)].map((m) => m[1]);
      expect(rows).toEqual([...t.rows.map(() => 'compare__row'), 'compare__row compare__row--ours']);
      const ours = table.slice(table.indexOf('compare__row--ours'));
      expect(ours).toMatch(new RegExp(`<th scope="row"[^>]*><span class="compare__name">${escaped(t.ours.name)}</span>`));
    });

    it(`${lang}: has the same rows as cards for a narrow screen, each cell beside its column's name`, () => {
      const t = strings[lang].landing.alternatives;
      const markup = renderToStaticMarkup(h(ComparisonTable, { lang }));
      const cards = markup.slice(markup.indexOf('<ul class="compare__cards"'));
      expect(count(cards, /<li class="compare__card/)).toBe(6);
      expect(count(cards, /<li class="compare__card compare__card--ours"/)).toBe(1);
      const pairs = [...cards.matchAll(/<dt>([^<]*)<[/]dt><dd>([^<]*)<[/]dd>/g)].map((m) => `${m[1]}=${m[2]}`);
      const expected = [...t.rows, t.ours].flatMap((row) => row.cells.map((cell, index) => `${escaped(t.columns[index] ?? '')}=${escaped(cell)}`));
      expect(pairs).toEqual(expected);
    });
  }
});
