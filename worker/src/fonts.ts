import display from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2';
import text from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2';

/*
 * The page's two typefaces, as the extension bundles them: Bricolage Grotesque and Inter, both
 * under the SIL Open Font License 1.1, in their Latin subsets.
 */

/** Each font by its address, as page.css asks for it. */
export const FONTS: ReadonlyMap<string, ArrayBuffer> = new Map([
  ['/fonts/display.woff2', display],
  ['/fonts/text.woff2', text],
]);

/** A week: a font changes only with the package it comes from. */
export const FONT_SECONDS = 7 * 24 * 60 * 60;

export const answerFont = (bytes: ArrayBuffer) =>
  new Response(bytes, {
    headers: {
      'Content-Type': 'font/woff2',
      'Cache-Control': `public, max-age=${String(FONT_SECONDS)}`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
