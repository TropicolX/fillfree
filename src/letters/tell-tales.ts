import type { Profile } from '../profiles/profile';
import type { Item } from '../tailoring/changes';
import { type Ask, rewriteTask, type RewriteOf, withRewrites } from '../writing/rewrite';
import { doesNow } from '../writing/still-there';
import { alsoTripped, sentencesOf, tellTalesIn } from '../writing/tell-tales';
import type { Sent } from './request';

/*
 * A cover letter's tell-tale sentences rewritten (SPEC 4.14), as an answer's are: one light
 * request for all of them across its paragraphs, each rewrite taken only where code finds it says
 * what its sentence did and trips nothing, and where it doesn't, mended as far as code safely
 * can. In a paragraph from a job they've left, a sentence that has them there now trips too.
 */

/** A paragraph as it's checked: its words, and the job or project it's from, where it has one. */
export interface Drafted {
  words: string;
  at?: Item;
}

/** What goes between paragraphs while they're checked as one text: no rewrite holds it. */
const BETWEEN = '\n\n';

/** Whether a job or project of the profile is a job they've left: it ended, and isn't now. */
function leftIn(profile: Profile, at: Item | undefined): boolean {
  if (at?.part !== 'job') return false;
  const job = profile.experience.find(({ id }) => id === at.id);
  return job !== undefined && !job.current && job.end !== null;
}

/**
 * A letter's paragraphs without their tell-tales, in order: where none trips, as they were and
 * with nothing sent; where the request fails, mended by code. `theirs` is their resume and
 * stories as sent, so a buzzword they wrote themselves stays; `posting` is the posting as sent,
 * so a word of the employer's that fillfree's cards use too stays, as the question's does in an
 * answer. `of` is what the text is to the request that rewrites it: a letter, or a note.
 */
export async function withoutTellTales(
  paragraphs: readonly Drafted[],
  profile: Profile,
  { theirs, posting }: Pick<Sent, 'theirs' | 'posting'>,
  ask: Ask,
  of: RewriteOf = 'letter',
): Promise<string[]> {
  const text = paragraphs.map(({ words }) => words).join(BETWEEN);
  // Where each paragraph starts in the text, so a sentence is known by the paragraph it's in.
  let offset = 0;
  const starts = paragraphs.map(({ words }) => {
    const start = offset;
    offset += words.length + BETWEEN.length;
    return start;
  });
  const inLeft = (start: number) => {
    const n = starts.findLastIndex((from) => from <= start);
    return leftIn(profile, paragraphs[n]?.at);
  };
  const now = sentencesOf(text).filter(({ start, words }) => inLeft(start) && doesNow(words));
  const tripped = alsoTripped(tellTalesIn(text, theirs, posting), now, 'a job left, told as now');
  const words = paragraphs.map(({ words: each }) => each);
  if (tripped.length === 0) return words;
  const rewrites = await ask(rewriteTask(text, tripped, theirs, of)).catch(() => undefined);
  const result = withRewrites(text, tripped, rewrites?.sentences, theirs, [], posting);
  const kept = result.split(BETWEEN);
  return kept.length === paragraphs.length ? kept : words;
}
