import { expect, it } from 'vitest';
import { widthOf } from '../../documents/fonts';
import { documentFaces } from './document-faces';

it('reads Inter and Source Serif 4 from the extension’s own files, each as its typeface', async () => {
  const faces = documentFaces();
  const [inter, serif] = await Promise.all([faces('inter'), faces('source-serif')]);
  expect([inter.typeface, serif.typeface]).toEqual(['inter', 'source-serif']);
  expect(widthOf(inter.regular, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(169.7266, 4);
  expect(widthOf(serif.bold, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(181.082, 3);
});
