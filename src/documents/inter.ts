import latinBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import latinRegular from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import latinExtBold from '@fontsource/inter/files/inter-latin-ext-700-normal.woff?url';
import latinExtRegular from '@fontsource/inter/files/inter-latin-ext-400-normal.woff?url';
import vietnameseBold from '@fontsource/inter/files/inter-vietnamese-700-normal.woff?url';
import vietnameseRegular from '@fontsource/inter/files/inter-vietnamese-400-normal.woff?url';
import greekBold from '@fontsource/inter/files/inter-greek-700-normal.woff?url';
import greekRegular from '@fontsource/inter/files/inter-greek-400-normal.woff?url';
import cyrillicBold from '@fontsource/inter/files/inter-cyrillic-700-normal.woff?url';
import cyrillicRegular from '@fontsource/inter/files/inter-cyrillic-400-normal.woff?url';
import { loadFace } from './fonts';
import type { Faces } from './plain';

/*
 * Inter, regular and bold, as documents are set in it: Fontsource's static files, as WOFF, which
 * pdf-lib's fontkit embeds (it can't subset WOFF2), in the order of `SCRIPTS`.
 */

export const INTER = {
  regular: [latinRegular, latinExtRegular, vietnameseRegular, greekRegular, cyrillicRegular],
  bold: [latinBold, latinExtBold, vietnameseBold, greekBold, cyrillicBold],
} as const;

/** Inter's regular and bold as a document's faces, read from the extension's own files. */
export async function interFaces(): Promise<Faces> {
  const [regular, bold] = await Promise.all([loadFace(INTER.regular), loadFace(INTER.bold)]);
  return { typeface: 'inter', regular, bold };
}
