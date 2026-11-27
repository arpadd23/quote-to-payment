/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import enHtml from '../../en.html?raw';
import indexHtml from '../../index.html?raw';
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

    it(`${lang}: leaves out what needs JavaScript: the theme switch, the skip link to the demo, the back-to-top button`, () => {
      const html = renderStaticPage(lang);
      expect(html).not.toContain('theme-switch');
      expect(html).not.toContain('skip-link');
      expect(html).not.toContain('back-to-top');
      expect(html).toContain('class="lang-switch"');
    });
  }
});
