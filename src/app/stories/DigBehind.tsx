import { useMemo } from 'react';
import type { StoryFields } from '../../bank/entry';
import type { Speech } from '../../ui/components/SayIt';
import { storyBehind, type ResumeLine } from './behind';
import { TellingSteps, type TellingStep } from './TellingSteps';

/** The shape of a story behind a line, in the grey of the box before anything is typed. */
const EXAMPLE =
  'For example, two of the crew left in launch week, so I ran the handover, and we sailed on time.';

/**
 * "From your resume" (SPEC 4.14's "dig behind the bullets"; DESIGN 7's Stories page): the
 * resume's lines one at a time, each asking what's the story behind it, and a story kept for one
 * named by the line, so it isn't asked again.
 */
export function DigBehind({
  lines,
  hear,
  keep,
  speech,
  onDone,
}: {
  /** The lines to ask about, as the flow started (`linesOf`). */
  lines: readonly ResumeLine[];
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech?: Speech;
  /** Done: every line asked, or "Done for now". `kept` counts the stories kept. */
  onDone: (kept: number) => void;
}) {
  const steps = useMemo(
    () =>
      lines.map((line): TellingStep => ({
        ask: `“${line.text}”`,
        under: line.under,
        keeps: (words, facts) => storyBehind(line, words, facts),
      })),
    [lines],
  );
  return (
    <TellingSteps
      title="From your resume"
      counted="Line"
      prompt="What’s the story behind this?"
      hint="What was going on, what you did, and how it ended. Rough numbers are fine."
      example={EXAMPLE}
      steps={steps}
      hear={hear}
      keep={keep}
      speech={speech}
      onDone={onDone}
    />
  );
}
