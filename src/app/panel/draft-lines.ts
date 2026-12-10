import type { Draft } from './seen';

/*
 * What a question's card says about the draft in its box (DESIGN 6, "A draft on the question's
 * card"): over the box, what's in it and while it's written; under it, what it's written from.
 */

/** What the card says over a draft's box: while it's written, once it is, or their own words. */
export function draftLine({ state, from, swap, notQuite }: Draft): string {
  const story = from.shelf === 'stories';
  if (state === 'waiting' || state === 'writing') {
    if (notQuite !== undefined) return 'Writing it again…';
    if (swap === 'another') return 'Writing it from another story…';
    return story ? 'Writing it from your story…' : 'Writing it from what you told me…';
  }
  if (state === 'written') return 'Your AI wrote this. Change anything before you fill it in.';
  if (state === 'two') return 'Which sounds more like you?';
  return story
    ? 'Your story is in the box. Change it, or fill it in as it is.'
    : 'What you told me is in the box. Change it, or fill it in as it is.';
}

/** What a draft is written from, under its box: "From your story: Swapped the ferry rota." */
export function draftFrom({ from }: Draft): string {
  const said = from.shelf === 'stories' ? 'From your story' : 'From what you told me';
  if (from.name === '') return `${said}.`;
  return /[.!?…]$/u.test(from.name) ? `${said}: ${from.name}` : `${said}: ${from.name}.`;
}
