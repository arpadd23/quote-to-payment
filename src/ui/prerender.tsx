// The page as static HTML, written into index.html and en.html at build time (vite.config.ts).
// It is the running page's own first render (Root, from App.tsx), so main.tsx hydrates it:
// React adopts these nodes instead of painting the page a second time. A visitor without
// JavaScript reads the whole page and its links jump; in the demo's place they are told the
// demo needs JavaScript. Only the build imports this file, never the page bundle.

import { renderToString } from 'react-dom/server';
import { Root } from './App';
import type { Language } from './model';

/** renderToString, not renderToStaticMarkup: its markers between adjacent texts are what hydration matches. */
export function renderStaticPage(lang: Language): string {
  return renderToString(<Root lang={lang} />);
}
