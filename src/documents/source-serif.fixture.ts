import latinRegular from '@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff?inline';
import latinExtRegular from '@fontsource/source-serif-4/files/source-serif-4-latin-ext-400-normal.woff?inline';
import vietnameseRegular from '@fontsource/source-serif-4/files/source-serif-4-vietnamese-400-normal.woff?inline';
import greekRegular from '@fontsource/source-serif-4/files/source-serif-4-greek-400-normal.woff?inline';
import cyrillicRegular from '@fontsource/source-serif-4/files/source-serif-4-cyrillic-400-normal.woff?inline';
import latinBold from '@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff?inline';
import latinExtBold from '@fontsource/source-serif-4/files/source-serif-4-latin-ext-700-normal.woff?inline';
import vietnameseBold from '@fontsource/source-serif-4/files/source-serif-4-vietnamese-700-normal.woff?inline';
import greekBold from '@fontsource/source-serif-4/files/source-serif-4-greek-700-normal.woff?inline';
import cyrillicBold from '@fontsource/source-serif-4/files/source-serif-4-cyrillic-700-normal.woff?inline';
import { inlinedFace } from './inter.fixture';

/*
 * Source Serif 4 for tests, regular and bold, as `INTER_FOR_TESTS` has Inter: from the package
 * the extension ships it from, each file's bytes as Vite inlines them.
 */

/** Each weight's files in the order of `SCRIPTS`, as `SOURCE_SERIF` has them. */
export const SOURCE_SERIF_FOR_TESTS = {
  typeface: 'source-serif',
  regular: inlinedFace([
    latinRegular,
    latinExtRegular,
    vietnameseRegular,
    greekRegular,
    cyrillicRegular,
  ]),
  bold: inlinedFace([latinBold, latinExtBold, vietnameseBold, greekBold, cyrillicBold]),
} as const;
