import { fileURLToPath } from 'node:url';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { withAbsoluteOgImage } from './src/ui/site';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PRERENDER = '/src/ui/prerender.tsx';
const STATIC_PAGES: Record<string, 'hu' | 'en'> = { '/index.html': 'hu', '/en.html': 'en' };
const EMPTY_ROOT = '<div id="root"></div>';

// The page around the demo is written into index.html and en.html as static HTML, so a
// visitor without JavaScript can read it and follow its links, and the first paint needs no
// script. src/ui/prerender.tsx renders the running page's own first render with React on the
// build machine; the page bundle never includes it. The running page hydrates that HTML
// (React adopts its nodes) and adds the demo after mount.
function prerenderLanding(): Plugin {
  return {
    name: 'prerender-landing',
    async transformIndexHtml(html, context) {
      const lang = STATIC_PAGES[context.path];
      if (!lang) return html;
      if (!html.includes(EMPTY_ROOT)) throw new Error(`${context.path}: no empty ${EMPTY_ROOT} to fill`);
      const module = (
        context.server
          ? await context.server.ssrLoadModule(PRERENDER)
          : (await runnerImport<{ renderStaticPage: (lang: 'hu' | 'en') => string }>(PRERENDER, {
              root: ROOT,
              configFile: false,
              logLevel: 'error',
              plugins: [react()],
            })).module
      ) as { renderStaticPage: (lang: 'hu' | 'en') => string };
      return html.replace(EMPTY_ROOT, `<div id="root">${module.renderStaticPage(lang)}</div>`);
    },
  };
}

// The HTML entries carry the site's Content-Security-Policy, which allows no inline script.
// The dev server's React refresh preamble is an inline script, so in dev only the policy is
// loosened for scripts. The built pages ship the policy exactly as written in the HTML.
function devOnlyInlineScripts(): Plugin {
  return {
    name: 'dev-only-inline-scripts',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
    },
  };
}

// Link preview readers need an absolute og:image, so each page's image is resolved against the
// live address (src/ui/site.ts). It runs before Vite rewrites the page's paths, which leaves an
// absolute address alone; every other path stays relative.
function absoluteOgImage(): Plugin {
  return {
    name: 'absolute-og-image',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        return STATIC_PAGES[context.path] ? withAbsoluteOgImage(html) : html;
      },
    },
  };
}

export default defineConfig({
  // Relative asset paths, so the built folder works under any path of the Owner's site.
  base: './',
  plugins: [react(), devOnlyInlineScripts(), absoluteOgImage(), prerenderLanding()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      // Only the two public pages. The showcase renders every component from hand-written
      // fixture values, among them a sample recorded-run footer, so the build leaves it out:
      // only the dev server serves it (`npm run dev`, at /showcase.html).
      input: {
        index: 'index.html',
        en: 'en.html',
      },
    },
  },
});
