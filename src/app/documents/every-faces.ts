import type { Faces } from '../../documents/plain';
import type { FacesByTypeface } from '../../documents/templates';
import type { Typeface } from '../../documents/typefaces';

/** Every typeface's faces, as a template may be set in any of them. */
export async function everyFaces(
  faces: (typeface: Typeface) => Promise<Faces>,
): Promise<FacesByTypeface> {
  const [inter, serif] = await Promise.all([faces('inter'), faces('source-serif')]);
  return { inter, 'source-serif': serif };
}
