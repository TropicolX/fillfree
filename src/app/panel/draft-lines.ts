import { ERRORS } from '../../errors/errors';
import { isFromResume } from '../../writing/from-resume';
import { isFromTaps } from '../../writing/from-taps';
import type { Draft } from './seen';

/*
 * What a question's card says about the draft in its box (DESIGN 6, "A draft on the question's
 * card"): over the box, what's in it and while it's written; under it, what it's written from.
 */

/** What the card says over a draft's box: while it's written, once it is, or their own words. */
export function draftLine({ state, from, swap, notQuite }: Draft): string {
  // A draft from the resume says so, and says why where none came (DESIGN 6, "Other ways to
  // answer"): its box is as it was.
  const resumed = isFromResume(from);
  if (state === 'unanswered') return 'Your resume doesn’t say enough for this one.';
  if (state === 'failed') return ERRORS.draftUnwritten.words;
  const story = from.shelf === 'stories' && !resumed;
  if (state === 'waiting' || state === 'writing') {
    if (notQuite !== undefined) return 'Writing it again…';
    if (swap === 'another') return 'Writing it from another story…';
    if (resumed) return 'Writing it from your resume…';
    if (isFromTaps(from)) return 'Writing it from what you tapped…';
    return story ? 'Writing it from your story…' : 'Writing it from what you told me…';
  }
  if (state === 'written') return 'Your AI wrote this. Change anything before you fill it in.';
  if (state === 'two') return 'Which sounds more like you?';
  if (resumed) return 'The line from your resume is in the box. Change it, or fill it in as it is.';
  return story
    ? 'Your story is in the box. Change it, or fill it in as it is.'
    : 'What you told me is in the box. Change it, or fill it in as it is.';
}

/** The error a draft's line says, for its code under it: a draft their AI didn't write. */
export const draftError = ({ state }: Draft) =>
  state === 'failed' ? ERRORS.draftUnwritten : undefined;

/** Where it's from, then its name, if it has one, with a stop where the name has none. */
const named = (said: string, name: string) =>
  name === '' ? `${said}.` : /[.!?…]$/u.test(name) ? `${said}: ${name}` : `${said}: ${name}.`;

/** Whether some words open with a name: its words, its stop or cut left off, case and spaces aside. */
function opensWith(words: string, name: string): boolean {
  const flat = (text: string) => text.replace(/\s+/gu, ' ').trim().toLowerCase();
  const start = flat(name).replace(/[.!?…]+$/u, '');
  return start !== '' && flat(words).startsWith(start);
}

/**
 * What a draft is written from, under its box: "From your story: Swapped the ferry rota." One from
 * the resume names the job as the resume does, and says it's the weaker way. None where nothing
 * from the resume came. The entry's name is said only where it tells them more than the box does:
 * a story named by its first clause, in the box as they told it, would say its opening twice. Their
 * own words with no more to say have no line, as the one over the box says whose they are
 * (DESIGN 6, "A draft on the question's card", their own words).
 */
export function draftFrom({ from, state, words }: Draft): string {
  if (state === 'unanswered' || state === 'failed') return '';
  if (isFromResume(from)) {
    return `${named('From your resume', from.name)} Telling me more would make it stronger.`;
  }
  // What they tapped is in the answer already, so it isn't said over again.
  if (isFromTaps(from)) return 'From what you tapped, and what your resume says of it.';
  const said = from.shelf === 'stories' ? 'From your story' : 'From what you told me';
  const anew = from.name !== '' && !opensWith(words, from.name);
  if (state === 'own' && !anew) return '';
  return named(said, anew ? from.name : '');
}
