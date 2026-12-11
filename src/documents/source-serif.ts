import latinBold from '@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff?url';
import latinRegular from '@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff?url';
import latinExtBold from '@fontsource/source-serif-4/files/source-serif-4-latin-ext-700-normal.woff?url';
import latinExtRegular from '@fontsource/source-serif-4/files/source-serif-4-latin-ext-400-normal.woff?url';
import vietnameseBold from '@fontsource/source-serif-4/files/source-serif-4-vietnamese-700-normal.woff?url';
import vietnameseRegular from '@fontsource/source-serif-4/files/source-serif-4-vietnamese-400-normal.woff?url';
import greekBold from '@fontsource/source-serif-4/files/source-serif-4-greek-700-normal.woff?url';
import greekRegular from '@fontsource/source-serif-4/files/source-serif-4-greek-400-normal.woff?url';
import cyrillicBold from '@fontsource/source-serif-4/files/source-serif-4-cyrillic-700-normal.woff?url';
import cyrillicRegular from '@fontsource/source-serif-4/files/source-serif-4-cyrillic-400-normal.woff?url';
import { loadFace } from './fonts';
import type { Faces } from './plain';

/*
 * Source Serif 4, regular and bold, as documents are set in it, loaded as Inter is
 * (`inter.ts`): Fontsource's static files, as WOFF, in the order of `SCRIPTS`.
 */

export const SOURCE_SERIF = {
  regular: [latinRegular, latinExtRegular, vietnameseRegular, greekRegular, cyrillicRegular],
  bold: [latinBold, latinExtBold, vietnameseBold, greekBold, cyrillicBold],
} as const;

/** Source Serif 4's regular and bold as a document's faces, read from the extension's own files. */
export async function sourceSerifFaces(): Promise<Faces> {
  const [regular, bold] = await Promise.all([
    loadFace(SOURCE_SERIF.regular),
    loadFace(SOURCE_SERIF.bold),
  ]);
  return { typeface: 'source-serif', regular, bold };
}
