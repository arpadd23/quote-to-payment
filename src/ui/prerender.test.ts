/// <reference types="vite/client" />
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import enHtml from '../../en.html?raw';
import indexHtml from '../../index.html?raw';
import { Root } from './App';
import { SECTION_IDS } from './landing';
import { renderStaticPage } from './prerender';
import { strings } from './strings';

describe('the head of each page', () => {
  // docs/landing-copy.md, "Page head: description": it follows the hero, not "by itself".
  const DESCRIPTION = {
    hu: 'Három hét egy kitalált klímaszerelő cégnél: a rendszer rákérdez az árajánlatokra és emlékezteti a késve fizetőket. Emlékeztető csak akkor megy ki a nevedben, ha engeded.',
    en: 'Three weeks at an invented air-conditioning installer: the system follows up quotes and reminds late payers. No reminder goes out in your name unless you let it.',
  };
  const PAGES = { hu: indexHtml, en: enHtml };

  for (const lang of ['hu', 'en'] as const) {
    it(`${lang}: describes the page the same way for search and for link previews`, () => {
      const html = PAGES[lang];
      const content = (attribute: string) =>
        [...html.matchAll(new RegExp(`<meta[^>]*?${attribute}[^>]*?content="([^"]*)"`, 'g'))].map((m) => m[1]);
      expect(content('name="description"')).toEqual([DESCRIPTION[lang]]);
      expect(content('property="og:description"')).toEqual([DESCRIPTION[lang]]);
    });
  }
});

describe('the static HTML the build writes into each page', () => {
  for (const lang of ['hu', 'en'] as const) {
    it(`${lang}: has the navigation and every section, so the links jump with JavaScript off`, () => {
      const html = renderStaticPage(lang);
      for (const id of SECTION_IDS) {
        expect(html, id).toContain(`href="#${id}"`);
        expect(html, id).toContain(`<section id="${id}"`);
      }
      expect(html).toContain('<section id="top"');
      expect(html).toContain(strings[lang].landing.hero.primary);
    });

    it(`${lang}: says in the demo's place that the demo needs JavaScript, and only there`, () => {
      const html = renderStaticPage(lang);
      const demo = html.slice(html.indexOf('<section id="demo"'), html.indexOf('<section id="alternatives"'));
      expect(demo).toContain(`<noscript><p class="noscript">${strings[lang].page.noscript}</p></noscript>`);
      expect(html.split(strings[lang].page.noscript)).toHaveLength(2);
    });

    it(`${lang}: has what the running page shows first: the skip link, the theme switch at dark, the back-to-top button hidden`, () => {
      const html = renderStaticPage(lang);
      expect(html).toContain(`<a class="skip-link" href="#proposals-region">${strings[lang].page.skipToProposals}</a>`);
      // Dark is the page's default; a stored light theme is read only once the page runs.
      expect(html).toMatch(/<button type="button" role="switch" aria-checked="false" class="theme-switch">/);
      expect(html).toMatch(/<a class="back-to-top" href="#top" hidden="">/);
      expect(html).toContain('class="lang-switch"');
    });

    it(`${lang}: links each language at the address the host serves it, relative, never by its file name, so a switch costs no redirect`, () => {
      const html = renderStaticPage(lang);
      const languageLinks = [...html.matchAll(/<a href="([^"]*)" hrefLang="([a-z]+)"/g)].map((m) => [m[2], m[1]]);
      expect(languageLinks).toEqual([
        ['hu', './'],
        ['en', 'en'],
      ]);
      for (const page of [{ hu: indexHtml, en: enHtml }[lang], html]) {
        expect(page).not.toMatch(/(index|en)[.]html/);
      }
    });
  }
});

describe('the static HTML and the running page', () => {
  /**
   * A browser that holds everything the page could read on its first render: a stored light
   * theme, an address with a section, a scrolled page, a phone's media queries.
   */
  function withBrowser<T>(run: () => T): T {
    const scope = globalThis as { window?: unknown };
    const before = scope.window;
    scope.window = {
      localStorage: { getItem: () => 'light', setItem: () => undefined },
      location: { hash: '#alternatives', pathname: '/en.html' },
      matchMedia: () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }),
      innerHeight: 844,
      innerWidth: 390,
      scrollY: 4000,
      setTimeout: () => 0,
      clearTimeout: () => undefined,
      requestAnimationFrame: () => 0,
      cancelAnimationFrame: () => undefined,
    };
    try {
      return run();
    } finally {
      if (before === undefined) delete scope.window;
      else scope.window = before;
    }
  }

  for (const lang of ['hu', 'en'] as const) {
    it(`${lang}: are the same markup on the running page's first render, whatever the browser holds, so React adopts the static nodes`, () => {
      const html = renderStaticPage(lang);
      const first = withBrowser(() => renderToString(createElement(Root, { lang })));
      expect(first).toBe(html);
    });
  }

  for (const [name, html] of [
    ['index.html', indexHtml],
    ['en.html', enHtml],
  ] as const) {
    it(`${name}: hides the theme switch and the skip link to the running demo when JavaScript is off, in the head, without a script`, () => {
      const head = html.slice(0, html.indexOf('</head>'));
      // !important: the stylesheet, which comes later, gives the switch a display of its own.
      expect(head).toMatch(/<noscript><style>[.]theme-switch,[ ]*[.]skip-link[ ]*[{][ ]*display:[ ]*none[ ]*!important;?[ ]*[}]<[/]style><[/]noscript>/);
    });
  }
});
