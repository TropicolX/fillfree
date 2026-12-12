import type { PostingPart } from '../boards/description';

/*
 * Whether a posting asks for a cover letter, as a job's detail says it ("Its posting asks for
 * one."): a heading or a line that names one, unless that line says it isn't needed (and not that
 * an application without one is turned away). Read in code, from the posting's own words, so
 * it's said with no AI.
 */

/** A cover letter, or a covering letter, as a pattern names it. */
const NAMED = String.raw`cover(?:ing)? letters?`;
/** "a", "an" or "any" before one, where there's a word there. */
const ANY = String.raw`(?: an?| any)?`;
/** A line's "don't" and the rest that say no. */
const NOT = String.raw`(?:don't|do not|doesn't|does not|won't|will not)`;

/** A cover letter, as a posting names it. */
const LETTER = new RegExp(String.raw`\b${NAMED}\b`, 'iu');

/** How a sentence says an application is turned away: "not be considered", "won't accept". */
const LOOKED_AT = String.raw`(?:consider(?:ed)?|review(?:ed)?|accept(?:ed)?|read)`;
const TURNED_AWAY = String.raw`(?:(?:not|n't|never) (?:be )?${LOOKED_AT}|\breject(?:ed)?)\b`;
/** An application without one, as a sentence says it. */
const WITHOUT = String.raw`\b(?:without|no)${ANY} ${NAMED}\b`;

/**
 * A sentence that says an application without one is turned away, in either order: "…without a
 * cover letter won't be considered", "We will not accept applications without a cover letter."
 */
const REFUSED = [
  String.raw`${WITHOUT}[^.;!?]*${TURNED_AWAY}`,
  String.raw`${TURNED_AWAY}[^.;!?]*${WITHOUT}`,
].map((pattern) => new RegExp(pattern, 'iu'));

/** A line that names a cover letter to say it isn't needed: "No cover letter needed." */
const UNASKED = [
  String.raw`\bno (?:need (?:for|of) (?:an? )?)?${NAMED}\b`,
  String.raw`\bwithout (?:an? )?${NAMED}\b`,
  String.raw`\b${NAMED} (?:is |are )?(?:optional|not (?:required|needed|necessary))\b`,
  String.raw`\b${NAMED}\s*\(optional\)`,
  String.raw`\b${NOT} (?:need|require|want|read)${ANY} ${NAMED}\b`,
  String.raw`\b(?:${NOT}|no) need to (?:send|include|submit|attach)${ANY} ${NAMED}\b`,
].map((pattern) => new RegExp(pattern, 'iu'));

/** Whether a line or heading asks for a cover letter. */
function asks(line: string): boolean {
  const said = line.replaceAll('’', "'");
  return (
    LETTER.test(said) &&
    (REFUSED.some((refused) => refused.test(said)) ||
      !UNASKED.some((unasked) => unasked.test(said)))
  );
}

/** Whether a posting asks for a cover letter, in any of its headings or lines. */
export function asksForLetter(parts: readonly PostingPart[]): boolean {
  return parts.some(({ headings, lines }) => headings.some(asks) || lines.some(asks));
}
