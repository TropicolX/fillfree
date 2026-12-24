import { useEffect, useRef } from 'react';
import type { StoryFields } from '../../bank/entry';
import type { Profile } from '../../profiles/profile';
import { STORY_THEMES, type StoryTheme } from '../../questions/themes';
import { glideRows } from '../../ui/components/glide-rows';
import moment from '../../ui/components/moment.module.css';
import type { Speech } from '../../ui/components/SayIt';
import type { ResumeLine } from './behind';
import { DigBehind } from './DigBehind';
import { FromWriting } from './FromWriting';
import { Practice } from './Practice';
import styles from './stories.module.css';
import { figure } from '../../lib/written-in';

/*
 * A way to add stories (SPEC 4.14's stocking up; DESIGN 7, "The Stories head"), started from the
 * Stories head or a common question's "Tell one", and shown in the page's place a step at a time
 * until it's done or left. It's one narrow column that asks a thing at a time, as the side panel
 * is, so it comes in, and each press in it moves, as the panel's does (DESIGN 5.4).
 */

/**
 * What stocking up works with: the resume, the stories in something pasted, what's heard in a
 * story, and keeping one.
 */
export interface Stocking {
  /** The resume in use, whose lines "From your resume" asks about; none before one's read. */
  profile: () => Promise<Profile | undefined>;
  /** The stories in something pasted, as passages of it (`storiesIn`). */
  find: (text: string) => Promise<readonly string[]>;
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
}

/** A way in under way: the resume's lines as it started, a round of practice, pasting, or a theme. */
export type Way =
  | { from: 'resume'; lines: readonly ResumeLine[] }
  | { from: 'practice'; questions: readonly string[] }
  | { from: 'writing' }
  | { from: 'theme'; theme: StoryTheme; question: string };

/** A way in, as it's named where what it kept is said. */
const FROM = {
  resume: 'your resume',
  practice: 'interview practice',
  writing: 'what you pasted',
} as const;

/** "A mistake" as it's said inside a sentence: "a mistake". */
export const lowerFirst = (words: string): string =>
  `${words.charAt(0).toLowerCase()}${words.slice(1)}`;

/**
 * What a way in kept, said once it's done: "Kept 2 stories from interview practice.", "Kept a
 * story about a mistake."; nothing where it kept none.
 */
export function keptWords(count: number, way: Way): string {
  if (count === 0) return '';
  if (way.from === 'theme') {
    const name = STORY_THEMES.find(({ id }) => id === way.theme)?.name ?? '';
    return `Kept a story about ${lowerFirst(name)}.`;
  }
  const stories = count === 1 ? 'a story' : `${figure(count)} stories`;
  return `Kept ${stories} from ${FROM[way.from]}.`;
}

export function WayIn({
  way,
  stocking,
  speech,
  onDone,
}: {
  way: Way;
  stocking: Stocking;
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech: Speech | undefined;
  /** It's done or left, having kept `count` stories. */
  onDone: (count: number) => void;
}) {
  const column = useRef<HTMLDivElement>(null);
  useEffect(
    () => (column.current === null ? undefined : glideRows(column.current, { keepsHeight: true })),
    [],
  );
  return (
    <div
      ref={column}
      className={`${styles['column'] ?? ''} ${moment['onward'] ?? ''}`}
      data-glide-rows
    >
      <Steps way={way} stocking={stocking} speech={speech} onDone={onDone} />
    </div>
  );
}

/** The way's own steps. */
function Steps({ way, stocking, speech, onDone }: Parameters<typeof WayIn>[0]) {
  const telling = { hear: stocking.hear, keep: stocking.keep, speech, onDone };
  if (way.from === 'resume') return <DigBehind lines={way.lines} {...telling} />;
  if (way.from === 'practice') return <Practice questions={way.questions} {...telling} />;
  if (way.from === 'theme')
    return <Practice title="Common questions" questions={[way.question]} {...telling} />;
  return <FromWriting find={stocking.find} {...telling} />;
}
