import { writtenIn } from '../../lib/written-in';

/*
 * The Jobs head's words where none of the jobs read fits well (DESIGN 7, "The Jobs head"): its
 * line counts what was found, so the sentence says why none is on the highlighter.
 */

/**
 * Where none of the jobs read fits the profile well: "None fits your profile well yet.", or, with
 * none scored, that none has a posting to read. `yours` is the profile, as "your profile".
 */
export function noneWellWords(
  jobs: number,
  scored: number,
  yours: string,
  { locale = writtenIn() }: { locale?: string } = {},
): string {
  if (scored === 0)
    return jobs === 1
      ? 'It has no posting to read, so it isn’t scored yet.'
      : 'None has a posting to read, so none is scored yet.';
  if (scored === jobs)
    return scored === 1 ? `It doesn’t fit ${yours} well yet.` : `None fits ${yours} well yet.`;
  return scored === 1
    ? `The one with a posting to read doesn’t fit ${yours} well yet.`
    : `None of the ${scored.toLocaleString(locale)} with a posting to read fits ${yours} well yet.`;
}
