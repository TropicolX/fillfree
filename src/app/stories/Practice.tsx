import { useMemo } from 'react';
import type { StoryFields } from '../../bank/entry';
import { examplesFor, tipFor } from '../../questions/practice';
import type { Speech } from '../../ui/components/SayIt';
import { TellingSteps, type TellingStep } from './TellingSteps';
import { storyPractised } from './told';

/** The shape of a story told in practice, in the grey of the box before anything is typed. */
const EXAMPLE =
  'For example, our two leads wanted different launch dates, so I put both plans side by side, and we went with the later one.';

/**
 * Interview practice (SPEC 4.14's "tell me your stories" chat that doubles as interview practice;
 * DESIGN 7's Stories page): questions interviewers ask, a question at a time, each with examples
 * of what might come to mind, and after each story told a tip on what interviewers listen for,
 * over its chips. A round of five, or one, where a common question has no story yet.
 */
export function Practice({
  title = 'Interview practice',
  questions,
  hear,
  keep,
  speech,
  onDone,
}: {
  /** What it's called, over the question: "Interview practice", unless it's asked from elsewhere. */
  title?: string;
  /** The questions it asks, as it started: a round (`practiceRound`), or one. */
  questions: readonly string[];
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech?: Speech;
  /** Done: every question asked, or "Done for now". `kept` counts the stories kept. */
  onDone: (kept: number) => void;
}) {
  const steps = useMemo(
    () =>
      questions.map((question): TellingStep => ({
        ask: question,
        under: examplesFor(question),
        keeps: (words, facts) => storyPractised(question, words, facts),
      })),
    [questions],
  );
  return (
    <TellingSteps
      title={title}
      counted="Question"
      prompt="What happened?"
      hint="What was going on, what you did, and how it ended."
      example={EXAMPLE}
      steps={steps}
      tip={tipFor}
      hear={hear}
      keep={keep}
      speech={speech}
      onDone={onDone}
    />
  );
}
