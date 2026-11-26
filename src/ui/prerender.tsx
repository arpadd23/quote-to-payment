// The page as static HTML, written into index.html and en.html at build time (vite.config.ts).
// A visitor without JavaScript reads the whole page and its links jump; in the demo's place
// they are told the demo needs JavaScript. With JavaScript the running page replaces it with
// the same markup and the demo. Only the build imports this file, never the page bundle.

import { renderToStaticMarkup } from 'react-dom/server';
import { LandingPage } from './components/LandingPage';
import type { Language } from './model';
import { chooseModel } from './model-source';
import { LANGUAGE_HREF, PORTFOLIO_URL } from './site';
import { strings } from './strings';

export function renderStaticPage(lang: Language): string {
  return renderToStaticMarkup(
    <LandingPage
      lang={lang}
      interactive={false}
      languageHref={LANGUAGE_HREF}
      demo={
        <noscript>
          <p className="noscript">{strings[lang].page.noscript}</p>
        </noscript>
      }
      source={chooseModel(lang).source}
      portfolioUrl={PORTFOLIO_URL}
    />,
  );
}
