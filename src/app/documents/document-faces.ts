import type { Faces } from '../../documents/plain';
import type { Typeface } from '../../documents/typefaces';

/** How each typeface's faces are read: its module and files, loaded only when first asked for. */
const READERS: Readonly<Record<Typeface, () => Promise<Faces>>> = {
  inter: () => import('../../documents/inter').then(({ interFaces }) => interFaces()),
  'source-serif': () =>
    import('../../documents/source-serif').then(({ sourceSerifFaces }) => sourceSerifFaces()),
};

/**
 * Each typeface's faces as the Documents page asks for them: read the first time, kept after, and
 * read again where a read failed.
 */
export function documentFaces(
  read: (typeface: Typeface) => Promise<Faces> = (typeface) => READERS[typeface](),
): (typeface: Typeface) => Promise<Faces> {
  const reads = new Map<Typeface, Promise<Faces>>();
  return (typeface) => {
    const known = reads.get(typeface);
    if (known !== undefined) return known;
    const reading = read(typeface);
    reads.set(typeface, reading);
    reading.catch(() => {
      if (reads.get(typeface) === reading) reads.delete(typeface);
    });
    return reading;
  };
}
