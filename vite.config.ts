import { fileURLToPath } from 'node:url';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PRERENDER = '/src/ui/prerender.tsx';
const STATIC_PAGES: Record<string, 'hu' | 'en'> = { '/index.html': 'hu', '/en.html': 'en' };
const EMPTY_ROOT = '<div id="root"></div>';

// The page around the demo is written into index.html and en.html as static HTML, so a
// visitor without JavaScript can read it and follow its links, and the first paint needs no
// script. src/ui/prerender.tsx renders it with React on the build machine; the page bundle
// never includes it. The running page replaces it with the same markup and the demo.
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

export default defineConfig({
  // Relative asset paths, so the built folder works under any path of the Owner's site.
  base: './',
  plugins: [react(), devOnlyInlineScripts(), prerenderLanding()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: 'index.html',
        en: 'en.html',
        showcase: 'showcase.html',
      },
    },
  },
});
