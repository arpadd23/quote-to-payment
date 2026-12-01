// Where the page sits on the Owner's site. Shared by the running page and the static HTML the
// build writes, so both link the same places.

import type { Language } from './model';

export const PORTFOLIO_URL = 'https://arpaddemeter.com/';

/** The live demo's folder. The build itself stays relative; only the link preview image needs it. */
export const LIVE_DEMO_URL = 'https://arpaddemeter.com/demo/quote-to-cash/';

/**
 * The language switch's targets: the addresses the host serves the pages at. The host serves a
 * page at its address without `.html` and redirects the `.html` address there, so the file names
 * would cost each switch a redirect. Relative, so the built folder works under any path.
 */
export const LANGUAGE_HREF: Readonly<Record<Language, string>> = { hu: './', en: 'en' };

const OG_IMAGE = /(<meta property="og:image" content=")([^"]*)(")/g;

/**
 * The page with its og:image resolved against the live address. Many link preview readers
 * cannot use a relative image path. The page names the image as a path from the demo's own
 * folder (`/og-image.png`, a file of `public/`), so the leading slash means that folder, not
 * the site's root. A plugin in vite.config.ts runs this on index.html and en.html, in the
 * build and on the dev server alike.
 */
export function withAbsoluteOgImage(html: string): string {
  const found = html.match(OG_IMAGE)?.length ?? 0;
  if (found !== 1) throw new Error(`expected exactly one og:image, found ${found}`);
  return html.replace(OG_IMAGE, (_, start: string, path: string, end: string) =>
    `${start}${new URL(path.replace(/^[/]/, ''), LIVE_DEMO_URL).href}${end}`,
  );
}
