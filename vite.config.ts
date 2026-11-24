import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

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
  plugins: [react(), devOnlyInlineScripts()],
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
