import latinRegular from '@fontsource/inter/files/inter-latin-400-normal.woff?inline';
import latinExtRegular from '@fontsource/inter/files/inter-latin-ext-400-normal.woff?inline';
import vietnameseRegular from '@fontsource/inter/files/inter-vietnamese-400-normal.woff?inline';
import greekRegular from '@fontsource/inter/files/inter-greek-400-normal.woff?inline';
import cyrillicRegular from '@fontsource/inter/files/inter-cyrillic-400-normal.woff?inline';
import latinBold from '@fontsource/inter/files/inter-latin-700-normal.woff?inline';
import latinExtBold from '@fontsource/inter/files/inter-latin-ext-700-normal.woff?inline';
import vietnameseBold from '@fontsource/inter/files/inter-vietnamese-700-normal.woff?inline';
import greekBold from '@fontsource/inter/files/inter-greek-700-normal.woff?inline';
import cyrillicBold from '@fontsource/inter/files/inter-cyrillic-700-normal.woff?inline';
import { faceOf, type Face } from './fonts';

/*
 * Inter for tests, regular and bold, from the package the extension ships it from: each file's
 * bytes as Vite inlines them, so the same faces load in Node and in the browser.
 */

const bytesOf = (inlined: string): Uint8Array =>
  Uint8Array.from(atob(inlined.slice(inlined.indexOf(',') + 1)), (letter) => letter.charCodeAt(0));

/** A face from its files as Vite inlines them (`?inline`), in the order a character is looked for. */
export const inlinedFace = (files: readonly string[]): Face => faceOf(files.map(bytesOf));

/** Each weight's files in the order of `SCRIPTS`, as `INTER` has them. */
export const INTER_FOR_TESTS = {
  typeface: 'inter',
  regular: inlinedFace([
    latinRegular,
    latinExtRegular,
    vietnameseRegular,
    greekRegular,
    cyrillicRegular,
  ]),
  bold: inlinedFace([latinBold, latinExtBold, vietnameseBold, greekBold, cyrillicBold]),
} as const;
