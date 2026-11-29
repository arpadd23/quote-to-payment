/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import enHtml from '../../en.html?raw';
import indexHtml from '../../index.html?raw';
import { LIVE_DEMO_URL, withAbsoluteOgImage } from './site';

describe('the link preview image of each page, as the build rewrites it', () => {
  for (const [name, html, image] of [
    ['index.html', indexHtml, 'og-image.png'],
    ['en.html', enHtml, 'og-image-en.png'],
  ] as const) {
    it(`${name}: points at its own picture under the live address, so a link preview reader that cannot resolve a relative path still finds it`, () => {
      const built = withAbsoluteOgImage(html);
      const ogImages = [...built.matchAll(/<meta property="og:image" content="([^"]*)" [/]>/g)].map((m) => m[1]);
      expect(ogImages).toEqual([`${LIVE_DEMO_URL}${image}`]);
    });

    it(`${name}: changes nothing else in the page`, () => {
      const built = withAbsoluteOgImage(html);
      const original = `<meta property="og:image" content="/${image}" />`;
      expect(html).toContain(original);
      expect(built.replace(`<meta property="og:image" content="${LIVE_DEMO_URL}${image}" />`, original)).toBe(html);
    });
  }

  it('refuses a page without exactly one og:image, so the build never ships a page without its preview', () => {
    const page = (images: number) =>
      `<head>${'<meta property="og:image" content="/og-image.png" />'.repeat(images)}</head>`;
    expect(() => withAbsoluteOgImage(page(0))).toThrow(/og:image/);
    expect(() => withAbsoluteOgImage(page(2))).toThrow(/og:image/);
  });
});
