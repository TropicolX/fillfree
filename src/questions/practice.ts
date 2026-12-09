import { piecesIn } from './gaps';
import { sparksFor } from './sparks';
import { themeOf, type StoryTheme } from './themes';

/*
 * Interview practice (SPEC 4.14's stocking up: a five-minute "tell me your stories" chat that
 * doubles as interview practice). The "tell me about a time" questions interviewers ask most, in
 * fillfree's own words, five a round, and after each story one tip on what interviewers listen
 * for, found in code from the pieces it has (`piecesIn`), as the story card's nudges are.
 */

/** The questions, each in words its theme's sparks are tuned to (`sparksFor`). */
export const PRACTICE_QUESTIONS: readonly string[] = [
  'Tell me about a time you disagreed with someone you worked with.',
  'Tell me about something that went wrong, and what you did about it.',
  'Tell me about a time you took the lead.',
  'Tell me about a time you were under pressure to meet a deadline.',
  'What’s something you did that you’re proud of?',
  'Tell me about a time you had to learn something quickly.',
  'Tell me about a time you helped someone on your team.',
];

/**
 * The question asked about a theme, for a story on it: the Stories page's "Tell one", where no
 * story covers it yet. Each theme has one (`practice.test.ts`).
 */
export const questionOn = (theme: StoryTheme): string | undefined =>
  PRACTICE_QUESTIONS.find((question) => themeOf(question)?.id === theme);

/** How many questions a round asks: five, about a minute each, for SPEC's five minutes. */
export const ROUND = 5;

/**
 * The questions round `round` asks (the first is 0): five, going on from where the last round's
 * five ended and round to the start again, so a second round isn't the first again.
 */
export function practiceRound(round: number): string[] {
  const start = (round * ROUND) % PRACTICE_QUESTIONS.length;
  return [...PRACTICE_QUESTIONS, ...PRACTICE_QUESTIONS].slice(start, start + ROUND);
}

/** What might come to mind for a question, from its sparks: "For example: you and a…". */
export function examplesFor(question: string): string {
  const sparks = sparksFor(question).map((spark) => spark.charAt(0).toLowerCase() + spark.slice(1));
  const last = sparks.at(-1) ?? '';
  return `For example: ${sparks.slice(0, -1).join(', ')}, or ${last}.`;
}

/** What interviewers listen for that a story doesn't have yet, the first missing, as a tip. */
const TIPS = {
  part: 'Interviewers listen for your part. Next time, say what you did, with “I”.',
  ending: 'Interviewers listen for how it ended. Next time, end with what came of it.',
  number: 'A number makes it stick: how many, how long, how much. Rough is fine.',
} as const;

/** A story with all four pieces. */
const ALL_THERE =
  'That has what interviewers listen for: what was going on, your part, how it ended, and a number.';

/**
 * The one tip for a story told in practice: the first piece it's missing (their part, how it
 * ended, a number), or that it has them all. None for nothing told.
 */
export function tipFor(words: string): string | undefined {
  const has = piecesIn(words);
  if (!has.has('situation')) return undefined;
  const missing = (['part', 'ending', 'number'] as const).find((piece) => !has.has(piece));
  return missing === undefined ? ALL_THERE : TIPS[missing];
}
