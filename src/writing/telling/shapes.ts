import type { StoryTheme } from '../../questions/themes';

/*
 * The order a story is told in (SPEC 4.14: "Code picks a shape: the order things are told in, not
 * sentences"). A weak AI left to decide tells every story the same way, and so does a strong one:
 * code hands it an order, never a sentence, and gives the same person another one next time.
 */

/** What a step tells: one of the story's facts, or what was in their head, which their AI adds. */
export type Tells = 'started' | 'did' | 'ended';

export interface Step {
  /** What comes here, as the request says it. */
  say: string;
  /** The facts it's told from, where it's told from any. */
  from?: readonly Tells[];
}

export interface Shape {
  id: string;
  steps: readonly Step[];
}

/** A kind of story: a question's theme, or any other. */
export type StoryKind = StoryTheme | 'any';

const step = (say: string, ...from: readonly Tells[]): Step =>
  from.length === 0 ? { say } : { say, from };

/** The orders for each kind of story, three at least. */
export const SHAPES: Readonly<Record<StoryKind, readonly Shape[]>> = {
  disagreement: [
    {
      id: 'two sides',
      steps: [
        step('what the other person wanted and what you wanted, with your reason', 'started'),
        step('what bothered you about it'),
        step('what you did', 'did'),
        step('how it was settled, and stop there', 'ended'),
      ],
    },
    {
      id: 'how it came up',
      steps: [
        step('how it came up', 'started'),
        step('what you did, and why you did that', 'did'),
        step('how it ended, with a word on who had a point inside that same sentence', 'ended'),
      ],
    },
    {
      id: 'their side first',
      steps: [
        step('what was going on', 'started'),
        step('why they wanted it, as you saw it'),
        step('what you did', 'did'),
        step('where it was left', 'ended'),
      ],
    },
  ],
  mistake: [
    {
      id: 'why it was missed',
      steps: [
        step('what you were doing and what went wrong', 'started'),
        step('the ordinary reason you missed it'),
        step('what you did when you knew, with how you felt', 'did'),
        step('how it ended', 'ended'),
      ],
    },
    {
      id: 'when it was noticed',
      steps: [
        step('what went wrong', 'started'),
        step('what went through your head when you noticed'),
        step('what you did', 'did'),
        step('how it ended', 'ended'),
      ],
    },
    {
      id: 'what it did',
      steps: [
        step('what went wrong and why it mattered', 'started'),
        step('what you did first and why that', 'did'),
        step('how it ended', 'ended'),
      ],
    },
  ],
  lead: [
    {
      id: 'what was noticed',
      steps: [
        step('what you noticed', 'started'),
        step('why it bothered you'),
        step('what you did, with any doubt you had about it', 'did'),
        step('what came of it', 'ended'),
      ],
    },
    {
      id: 'straight to it',
      steps: [
        step('what was going on', 'started'),
        step('what you did about it', 'did'),
        step('how it ended, with what you make of it inside that same sentence', 'ended'),
      ],
    },
    {
      id: 'why nobody had',
      steps: [
        step('what was going on', 'started'),
        step('why you thought nobody else would pick it up'),
        step('what you did', 'did'),
        step('how it was after', 'ended'),
      ],
    },
  ],
  learning: [
    {
      id: 'not knowing it',
      steps: [
        step('what came up', 'started'),
        step('how you felt about not knowing it'),
        step('what you did', 'did'),
        step('how it went', 'ended'),
      ],
    },
    {
      id: 'the quickest way',
      steps: [
        step('what came up and why it could not wait', 'started'),
        step('what you did, and why that seemed quickest', 'did'),
        step('how it ended', 'ended'),
      ],
    },
    {
      id: 'what was hard',
      steps: [
        step('what came up', 'started'),
        step('what you did', 'did'),
        step('what was confusing or slow about it'),
        step('how it ended', 'ended'),
      ],
    },
  ],
  deadline: [
    {
      id: 'the worry',
      steps: [
        step('what turned up and why it was tight', 'started'),
        step('what worried you most'),
        step('what you did', 'did'),
        step('how it ended', 'ended'),
      ],
    },
    {
      id: 'what came first',
      steps: [
        step('the situation', 'started'),
        step('what you did first and why that', 'did'),
        step('how it went', 'ended'),
      ],
    },
    {
      id: 'what had to be right',
      steps: [
        step('what was due and what was in the way', 'started'),
        step('what you did', 'did'),
        step('what you thought mattered most to get right'),
        step('how it ended', 'ended'),
      ],
    },
  ],
  proud: [
    {
      id: 'why it is liked',
      steps: [
        step('what it is, named in the first few words, and what it was for', 'started'),
        step('why you like it, or what was hard about it, as a feeling'),
        step('what you did', 'did'),
        step('how it stands', 'ended'),
      ],
    },
    {
      id: 'why it was done',
      steps: [
        step('what it is, named in the first few words, and what made you do it', 'started'),
        step('why you cared about it'),
        step('what you did', 'did'),
        step('how it came out', 'ended'),
      ],
    },
    {
      id: 'the thing itself',
      steps: [
        step('what it is, named in the first few words, and what you did', 'started', 'did'),
        step('how it came out, with what you think of it inside that same sentence', 'ended'),
      ],
    },
  ],
  helping: [
    {
      id: 'the trouble',
      steps: [
        step('who was stuck and with what', 'started'),
        step('what you thought the trouble was'),
        step('what you did', 'did'),
        step('how it was after', 'ended'),
      ],
    },
    {
      id: 'why that way',
      steps: [
        step('what was going on, and how you felt about it', 'started'),
        step('what you did, and why you went that way', 'did'),
        step('what changed and what did not', 'ended'),
      ],
    },
    {
      id: 'their side',
      steps: [
        step('who it was and what was going on', 'started'),
        step('what it looked like from where they were'),
        step('what you did', 'did'),
        step('how it was after', 'ended'),
      ],
    },
  ],
  any: [
    {
      id: 'as it happened',
      steps: [
        step('what was going on', 'started'),
        step('what was in your head'),
        step('what you did', 'did'),
        step('how it ended', 'ended'),
      ],
    },
    {
      id: 'the reason with it',
      steps: [
        step('what was going on', 'started'),
        step('what you did, and why you did that', 'did'),
        step('how it ended', 'ended'),
      ],
    },
    {
      id: 'the thought after',
      steps: [
        step('what was going on', 'started'),
        step('what you did', 'did'),
        step('how it ended, with what you make of it inside that same sentence', 'ended'),
      ],
    },
  ],
};

/** A number from some text, always the same one: which shape comes first differs by story. */
function numberOf(text: string): number {
  let sum = 7;
  for (const letter of text) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
  return sum;
}

/**
 * The order for a person's next story of a kind: never the one their last was told in, and the one
 * they've gone longest without. `used` is the shapes of the answers they've had, oldest first;
 * `story` is what starts them off, so two people don't both begin with the first.
 */
export function nextShape(kind: StoryKind, used: readonly string[], story: string): Shape {
  const shapes = SHAPES[kind];
  const from = numberOf(story) % shapes.length;
  const turned = [...shapes.slice(from), ...shapes.slice(0, from)];
  return turned.reduce((best, shape) =>
    used.lastIndexOf(shape.id) < used.lastIndexOf(best.id) ? shape : best,
  );
}
