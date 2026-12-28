import { writtenIn } from '../../lib/written-in';

/*
 * The Jobs head's words where none of the jobs read fits well (DESIGN 7, "The Jobs head"): its
 * line counts what was found, so the sentence says why none is on the highlighter.
 */

/**
 * Where none of the jobs read fits the profile well: "None fits your profile well yet.", or, with
 * none scored, that none has a posting to read. `yours` is the profile, as "your profile". While the
 * scores of some are to come (`isScoring`), it's of those scored so far.
 */
export function noneWellWords(
  jobs: number,
  scored: number,
  yours: string,
  { isScoring = false, locale = writtenIn() }: { isScoring?: boolean; locale?: string } = {},
): string {
  if (scored === 0 && isScoring) return 'None is scored yet.';
  if (scored === 0)
    return jobs === 1
      ? 'It has no posting to read, so it isn’t scored yet.'
      : 'None has a posting to read, so none is scored yet.';
  if (scored === jobs)
    return scored === 1 ? `It doesn’t fit ${yours} well yet.` : `None fits ${yours} well yet.`;
  const which = isScoring ? 'scored so far' : 'with a posting to read';
  return scored === 1
    ? `The one ${which} doesn’t fit ${yours} well yet.`
    : `None of the ${scored.toLocaleString(locale)} ${which} fits ${yours} well yet.`;
}
