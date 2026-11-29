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

/** What a reader gets from the markup: the text, without the tags around parts of it, a no-break space read as a space. */
function textOf(markup: string): string {
  return markup.replace(/<[^>]*>/g, '').split(String.fromCharCode(160)).join(' ');
}

/** The part of the page from one section's start to the next one's. */
function sectionOf(markup: string, id: string, nextId: string): string {
  return markup.slice(markup.indexOf(`<section id="${id}"`), markup.indexOf(`<section id="${nextId}"`));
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
      // In an attribute (a label), or as text: a Demo day inside a line is set in mono by a tag of its own.
      const markup = page(lang);
      const text = textOf(markup);
      const t = strings[lang].landing;
      for (const leaf of leaves(t)) {
        // The sources line is a template; it is checked filled, below.
        if (leaf.path === 'alternatives.sources') continue;
        const shown = escaped(leaf.text);
        expect(markup.includes(shown) || text.includes(shown), `${leaf.path}: ${leaf.text}`).toBe(true);
      }
      const [before, after] = t.alternatives.sources.split('{docs}');
      expect(text).toContain(escaped(`${before}${t.alternatives.sourcesDocs}${after}`));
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

  for (const lang of LANGS) {
    it(`${lang}: opens the hero with its title, no eyebrow above it; the brand is said once, in the bar`, () => {
      const markup = page(lang);
      const hero = sectionOf(markup, 'top', 'problem');
      expect(hero).toMatch(/^<section id="top" class="hero" aria-labelledby="top-heading"><div class="wrap hero__inner"><h1 id="top-heading"/);
      expect(markup).not.toContain('eyebrow');
      const brand = escaped(strings[lang].landing.brand);
      expect(markup.split(brand)).toHaveLength(2);
      expect(markup).toContain(`<a class="site-header__brand" href="#top">${brand}</a>`);
    });
  }

  it('sets each day hint’s day with only its digits in mono, the period, the colon and the word in the sans', () => {
    const days = (lang: Language) =>
      [...sectionOf(page(lang), 'demo', 'alternatives').matchAll(/<strong class="hints__day">(.*?)<[/]strong>/g)].map((m) => m[1]);
    expect(days('hu')).toEqual(['<span class="num">1</span>. nap:', '<span class="num">2</span>. nap:', '<span class="num">3</span>. nap:']);
    expect(days('en')).toEqual(['Day <span class="num">1</span>:', 'Day <span class="num">2</span>:', 'Day <span class="num">3</span>:']);
  });

  it('puts the demo inside its section, after the section’s heading, lead and hints', () => {
    const markup = page('hu');
    const section = markup.slice(markup.indexOf('<section id="demo"'), markup.indexOf('<section id="alternatives"'));
    expect(section).toContain('THE DEMO');
    expect(section.indexOf('id="demo-heading"')).toBeLessThan(section.indexOf('THE DEMO'));
    expect(textOf(section)).toContain('Próbáld ki: te vagy a cégvezető.');
    expect(textOf(section).indexOf('3. nap:')).toBeLessThan(textOf(section).indexOf('THE DEMO'));
  });

  for (const lang of LANGS) {
    it(`${lang}: sets the problem as a row of three columns, each with its title, body and meta line, only the Demo day's digits in mono`, () => {
      const t = strings[lang].landing.problem;
      const section = sectionOf(page(lang), 'problem', 'how-it-works');
      const row = section.slice(section.indexOf('<ul class="cols">'), section.indexOf('</ul>'));
      const columns = [...row.matchAll(/<li class="col"><h3 class="col__title">([^<]*)<[/]h3><p class="col__body">([^<]*)<[/]p><p class="col__meta">(.*?)<[/]p><[/]li>/g)];
      expect(columns.map((m) => m[1])).toEqual(t.columns.map((c) => escaped(c.title)));
      expect(columns.map((m) => m[2])).toEqual(t.columns.map((c) => escaped(c.body)));
      expect(columns.map((m) => textOf(m[3] ?? ''))).toEqual(t.columns.map((c) => escaped(c.meta)));
      // Only the digits: the ordinal's period stays in the sans, after the mono span.
      expect(columns.map((m) => [...(m[3] ?? '').matchAll(/<span class="num">([^<]*)<[/]span>/g)].map((n) => n[1]))).toEqual([['2'], ['1'], []]);
      if (lang === 'hu') expect(columns.map((m) => /<[/]span>([^<]*)$/.exec(m[3] ?? '')?.[1])).toEqual(['. nap', '. nap', undefined]);
    });

    it(`${lang}: keeps the two figures, the decimal separator set apart so it does not take a whole mono cell`, () => {
      const t = strings[lang].landing.problem;
      const section = sectionOf(page(lang), 'problem', 'how-it-works');
      const values = [...section.matchAll(/<p class="stat__value num">(.*?)<[/]p>/g)].map((m) => m[1] ?? '');
      expect(values.map(textOf)).toEqual(t.figures.map((figure) => figure.value));
      expect(values[1]).toMatch(/^14<span class="stat__sep">[,.]<[/]span>5%$/);
    });

    it(`${lang}: has no solution section any more; How it works carries neither the old columns nor the reply block`, () => {
      const markup = page(lang);
      expect(markup).not.toContain('id="solution"');
      expect(markup).not.toContain('href="#solution"');
      const section = sectionOf(markup, 'how-it-works', 'demo');
      expect(section).not.toMatch(/point__|route|replies/);
    });

    it(`${lang}: draws How it works as an ordered list of the five stations, each named by an h3, its actors in lane order, each node naming its actor`, () => {
      const t = strings[lang].landing.how;
      const section = sectionOf(page(lang), 'how-it-works', 'demo');
      const list = section.slice(section.indexOf('<ol class="flow__stations">'), section.indexOf('</ol>'));
      expect(list.length).toBeGreaterThan(0);
      const stops = list.split(/<li class="flow__stop[^"]*">/).slice(1);
      expect(stops).toHaveLength(5);
      expect(stops.map((stop) => /<h3 class="flow__name">([^<]*)<[/]h3>/.exec(stop)?.[1])).toEqual(t.stations.map((station) => escaped(station.name)));
      const acts = stops.map((stop) =>
        [...stop.matchAll(/<li class="flow__act flow__act--(code|ai|you)"><span class="flow__who">([^<]*)<[/]span> <span class="flow__what">([^<]*)<[/]span><[/]li>/g)].map((m) => [m[1], m[2], m[3]]),
      );
      const expected = t.stations.map((station) =>
        (['code', 'ai', 'you'] as const).flatMap((actor) => {
          const what = station.acts[actor];
          return what === undefined ? [] : [[actor, escaped(t.lanes[actor]), escaped(what)]];
        }),
      );
      expect(acts).toEqual(expected);
      expect(list).toMatch(/<li class="flow__stop flow__stop--paid">/);
      expect(stops[4]).toContain('flow__name');
    });

    it(`${lang}: keeps the diagram's lines, arrows and lane names out of the reading order, and no mono or demo station class in it`, () => {
      const t = strings[lang].landing.how;
      const section = sectionOf(page(lang), 'how-it-works', 'demo');
      const figure = section.slice(section.indexOf('<div class="flow">'), section.indexOf('<div class="never">'));
      // A connector after each station but the last, every one hidden from screen readers.
      expect(count(figure, /class="flow__link"/)).toBe(4);
      expect(count(figure, /<span class="flow__link" aria-hidden="true"><[/]span>/)).toBe(4);
      const lanes = [...figure.matchAll(/<p class="flow__lane flow__lane--(code|ai|you)" aria-hidden="true">([^<]*)<[/]p>/g)].map((m) => [m[1], m[2]]);
      expect(lanes).toEqual((['code', 'ai', 'you'] as const).map((actor) => [actor, escaped(t.lanes[actor])]));
      expect(figure).not.toContain('class="num"');
      expect(section).not.toMatch(/class="station/);
    });

    it(`${lang}: explains the node styles in a legend under the diagram, each actor by name`, () => {
      const t = strings[lang].landing.how;
      const section = sectionOf(page(lang), 'how-it-works', 'demo');
      const legend = section.slice(section.indexOf('<ul class="flow__legend">'), section.indexOf('</ul>', section.indexOf('<ul class="flow__legend">')));
      const items = [...legend.matchAll(/<li class="flow__key flow__key--(code|ai|you)">(.*?)<[/]li>/g)].map((m) => [m[1], textOf(m[2] ?? '')]);
      expect(items).toEqual((['code', 'ai', 'you'] as const).map((actor) => [actor, escaped(`${t.lanes[actor]}: ${t.legend[actor]}`)]));
      expect(count(legend, /class="flow__swatch[^"]*" aria-hidden="true"/)).toBe(3);
    });

    it(`${lang}: orders How it works as heading, lead, diagram, legend, then the never list with its heading and test line`, () => {
      const t = strings[lang].landing.how;
      const section = sectionOf(page(lang), 'how-it-works', 'demo');
      const at = (text: string) => section.indexOf(text);
      const order = [
        at('id="how-it-works-heading"'),
        at(`<p class="landing__lead">${escaped(t.lead)}</p>`),
        at('<ol class="flow__stations">'),
        at('<ul class="flow__legend">'),
        at(`<h3 class="never__heading">${escaped(t.neverHeading)}</h3>`),
        at(`<p class="never__note">${escaped(t.neverNote)}</p>`),
        at('<ul class="never__list">'),
      ];
      expect(order.every((index) => index >= 0), JSON.stringify(order)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it(`${lang}: sets Examples as three demo cases, each the customer's words in a blockquote, what the system did, and a meta line with the Demo day in mono`, () => {
      const t = strings[lang].landing.examples;
      const section = sectionOf(page(lang), 'examples', 'demo');
      expect(section).toContain(`<p class="landing__lead">${escaped(t.lead)}</p>`);
      const list = section.slice(section.indexOf('<ul class="cases">'), section.indexOf('</ul>'));
      const cases = [
        ...list.matchAll(
          /<li class="case"><figure class="case__figure"><blockquote class="case__quote"><p>([^<]*)<[/]p><[/]blockquote><p class="case__label">([^<]*)<[/]p><p class="case__did">([^<]*)<[/]p><figcaption class="case__meta">(.*?)<[/]figcaption><[/]figure><[/]li>/g,
        ),
      ];
      expect(cases.map((m) => m[1])).toEqual(t.cases.map((c) => escaped(c.quote)));
      expect(cases.map((m) => m[2])).toEqual(t.cases.map(() => escaped(t.label)));
      expect(cases.map((m) => m[3])).toEqual(t.cases.map((c) => escaped(c.did)));
      expect(cases.map((m) => textOf(m[4] ?? ''))).toEqual(t.cases.map((c) => escaped(c.meta)));
      // Only the digits: the ordinal's period stays in the sans, after the mono span.
      expect(cases.map((m) => [...(m[4] ?? '').matchAll(/<span class="num">([^<]*)<[/]span>/g)].map((n) => n[1]))).toEqual([['3'], ['6'], ['9']]);
      if (lang === 'hu') expect(cases.map((m) => /<[/]span>([^<]*)$/.exec(m[4] ?? '')?.[1])).toEqual(['. nap', '. nap', '. nap']);
    });

    it(`${lang}: has one link under the cases, to the demo, and none inside them`, () => {
      const t = strings[lang].landing.examples;
      const section = sectionOf(page(lang), 'examples', 'demo');
      expect(count(section, /<a /)).toBe(1);
      const link = section.indexOf(`<p class="landing__more"><a href="#demo">${escaped(t.demoLink)}</a></p>`);
      expect(link).toBeGreaterThan(section.indexOf('</ul>'));
    });

    it(`${lang}: sets Why this as a row of four columns, each with its title, body and the meta line that says where to check it`, () => {
      const t = strings[lang].landing.whyUs;
      const section = sectionOf(page(lang), 'why-us', 'contact');
      const row = section.slice(section.indexOf('<ul class="cols cols--four">'), section.indexOf('</ul>'));
      const columns = [...row.matchAll(/<li class="col"><h3 class="col__title">([^<]*)<[/]h3><p class="col__body">([^<]*)<[/]p><p class="col__meta">([^<]*)<[/]p><[/]li>/g)];
      expect(columns.map((m) => m[1])).toEqual(t.columns.map((c) => escaped(c.title)));
      expect(columns.map((m) => m[2])).toEqual(t.columns.map((c) => escaped(c.body)));
      expect(columns.map((m) => m[3])).toEqual(t.columns.map((c) => escaped(c.meta)));
      expect(section).not.toMatch(/point|<a /);
    });

    it(`${lang}: shows all seven never-events in the never list, the approval of a won or lost quote last`, () => {
      const section = sectionOf(page(lang), 'how-it-works', 'demo');
      const list = section.slice(section.indexOf('<ul class="never__list">'), section.indexOf('</ul>', section.indexOf('<ul class="never__list">')));
      const items = [...list.matchAll(/<li>([^<]*)<[/]li>/g)].map((m) => m[1]);
      expect(items).toHaveLength(7);
      const last = lang === 'hu' ? 'Egy ajánlat sem lesz megnyert vagy elveszett munkatársi jóváhagyás nélkül.' : 'No quote is marked won or lost without a staff member’s approval.';
      expect(items[6]).toBe(escaped(last));
    });
  }

  it('sets a heading of two sentences as two phrases, so its line breaks between them first', () => {
    const markup = page('en');
    expect(markup).toContain('<span class="phrase">No quote slips away.</span> <span class="phrase">No overdue invoice goes unchased.</span></h1>');
    const problem = /<h2 id="problem-heading"[^>]*>(.*?)<[/]h2>/.exec(markup)?.[1] ?? '';
    expect(problem.split(String.fromCharCode(160)).join('_')).toBe('<span class="phrase">The_quote goes out.</span> <span class="phrase">Then silence.</span>');
  });

  it('links the hero buttons, the Examples link and the contact button where the copy says', () => {
    const markup = page('en');
    expect(markup).toMatch(/<a class="btn btn--primary" href="#demo">Try the demo<[/]a>/);
    expect(markup).toMatch(/<a class="hero__secondary" href="#how-it-works">How does it work[?]<[/]a>/);
    expect(markup).toMatch(/<a href="#demo">See all three in the demo<[/]a>/);
    expect(markup).toMatch(/<a class="btn btn--primary" href="https:[/][/]example.test[/]">Write on the portfolio site<[/]a>/);
  });

  for (const lang of LANGS) {
    it(`${lang}: sets Contact as its heading, one sentence and the primary button to the portfolio site, nothing else`, () => {
      const t = strings[lang].landing.contact;
      const markup = page(lang);
      const section = markup.slice(markup.indexOf('<section id="contact"'), markup.indexOf('</section>', markup.indexOf('<section id="contact"')));
      const inner = section.slice(section.indexOf('</h2>') + '</h2>'.length, section.lastIndexOf('</div>'));
      expect(inner).toBe(
        `<p class="contact__text">${escaped(t.sentence)}</p><p class="contact__action"><a class="btn btn--primary" href="https://example.test/">${escaped(t.button)}</a></p>`,
      );
      expect(textOf(section)).toContain(escaped(t.heading));
      expect(markup).not.toMatch(/mailto:|getting-started|steps/);
    });
  }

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

  it('starts with the skip link and ends with the back-to-top button, hidden until the visitor scrolls', () => {
    const markup = page('hu');
    expect(markup.indexOf('<a class="skip-link" href="#proposals-region">')).toBe(0);
    expect(markup).toMatch(/<a class="back-to-top" href="#top" hidden="">[^<]*<[/]a>$/);
  });

  it('ends with the footer', () => {
    const markup = page('en');
    expect(markup.indexOf('<section id="contact"')).toBeGreaterThan(0);
    expect(markup.indexOf('<footer')).toBeGreaterThan(markup.indexOf('<section id="contact"'));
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
