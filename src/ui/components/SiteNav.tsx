// The page's sticky navigation bar and its back-to-top button. Both are plain links to
// in-page targets, so they work with JavaScript off; LandingPage adds the smooth scroll, the
// focus on arrival and the active section when it runs.

import { useEffect, useRef, type RefObject } from 'react';
import { SECTION_IDS, TOP_ID, type SectionId } from '../landing';
import type { Language } from '../model';
import type { Theme } from '../preferences';
import { strings } from '../strings';
import { LanguageSwitch, ThemeSwitch } from './Header';

export interface SiteHeaderProps {
  lang: Language;
  /** The section being read, marked with aria-current="location"; none above the first. */
  active: SectionId | null;
  languageHref: Readonly<Record<Language, string>>;
  /** The theme switch, which needs JavaScript; absent from the static HTML. */
  theme?: { value: Theme; onChange: (theme: Theme) => void };
}

export function SiteHeader(props: SiteHeaderProps) {
  const t = strings[props.lang];
  const list = useRef<HTMLUListElement>(null);
  useKeepInStrip(list, props.active);
  return (
    <header className="site-header">
      <div className="wrap site-header__inner">
        <a className="site-header__brand" href={`#${TOP_ID}`}>
          {t.landing.brand}
        </a>
        <nav className="site-nav" aria-label={t.landing.navLabel}>
          <ul ref={list} className="site-nav__list">
            {SECTION_IDS.map((id) => (
              <li key={id}>
                <a className="site-nav__link" href={`#${id}`} aria-current={props.active === id ? 'location' : undefined}>
                  {t.landing.nav[id]}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="site-header__settings" role="group" aria-label={t.header.settings}>
          <LanguageSwitch current={props.lang} href={props.languageHref} />
          {props.theme ? (
            <ThemeSwitch lang={props.lang} theme={props.theme.value} onChange={props.theme.onChange} />
          ) : null}
        </div>
      </div>
    </header>
  );
}

/**
 * On a phone the links are a strip that scrolls sideways; the active one is kept in it, so the
 * visitor sees where they are. Only the strip scrolls, never the page.
 */
function useKeepInStrip(list: RefObject<HTMLUListElement | null>, active: SectionId | null) {
  useEffect(() => {
    const strip = list.current;
    const link = strip?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!strip || !link || strip.scrollWidth <= strip.clientWidth) return;
    const box = strip.getBoundingClientRect();
    const own = link.getBoundingClientRect();
    if (own.left >= box.left && own.right <= box.right) return;
    // Px: how far the link sits from the strip's left edge, less a little room before it.
    strip.scrollBy({ left: own.left - box.left - 16, behavior: 'auto' });
  }, [list, active]);
}

export function BackToTop({ lang, shown }: { lang: Language; shown: boolean }) {
  return (
    <a className="back-to-top" href={`#${TOP_ID}`} hidden={!shown}>
      {strings[lang].landing.backToTop}
    </a>
  );
}
