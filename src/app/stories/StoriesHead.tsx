import type { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { coverage, STORY_THEMES, type StoryTheme } from '../../questions/themes';
import { Highlighter } from '../../ui/components/Brand';
import { BrandDeck } from '../../ui/components/BrandDeck';
import { Button } from '../../ui/components/Button';
import { PageHead } from '../PageHead';
import { lowerFirst } from './WayIn';
import styles from './stories.module.css';

/*
 * The Stories page's head (DESIGN 7, "The Stories head"): how many of the common questions have a
 * story to answer from, the one to tell next, and the ways to add stories, the main one as the
 * white pill and the others as links after "or".
 */

/** A way the head starts: from the resume, practice, pasting, or a common question's. */
export type Start = 'resume' | 'practice' | 'writing' | { theme: StoryTheme; question: string };

/** The ways in besides a theme's, as their links name them. */
const WAYS = {
  resume: 'From your resume',
  practice: 'Interview practice',
  writing: 'From a letter or review',
} as const;
type Named = keyof typeof WAYS;

const ANSWERS =
  'fillfree answers “tell us about a time” questions from your stories, in your words.';

/** The id of the control that starts `start`, from the page's own id, for focus to come back to. */
export const startId = (base: string, start: Named | 'main' | StoryTheme): string =>
  `${base}-${start}`;

export function StoriesHead({
  kept,
  resume,
  said,
  base,
  onStart,
}: {
  /** The person's stories; none while the bank is read. */
  kept: readonly BankEntry[] | undefined;
  /** Whether their resume has lines left to tell; none while it's read. */
  resume: boolean | undefined;
  /** What the last way in kept, said under the actions. */
  said: string;
  /** The page's own id, that each start's id is made from. */
  base: string;
  /** A way in is started by the control with id `from`. */
  onStart: (start: Start, from: string) => void;
}) {
  const picture = <BrandDeck />;
  if (kept === undefined || resume === undefined)
    return <PageHead title="Stories" counting picture={picture} />;

  const themes = coverage(kept);
  const covered = themes.filter(({ stories }) => stories > 0).length;
  const next = STORY_THEMES.find(
    ({ id }) =>
      themes.some(({ theme, stories }) => theme === id && stories === 0) &&
      questionOn(id) !== undefined,
  );
  const line =
    kept.length === 0 ? (
      <>
        Tell it <Highlighter size="step">once.</Highlighter>
      </>
    ) : (
      <>
        <Highlighter size="step">
          {covered.toLocaleString()} of {themes.length.toLocaleString()}
        </Highlighter>{' '}
        covered.
      </>
    );

  // The main way in, what the sentence says of it, and the others after it.
  let main: { start: Start; words: string; sentence: string };
  if (kept.length === 0)
    main = resume
      ? {
          start: 'resume',
          words: 'Start from your resume',
          sentence: `${ANSWERS} Start from a line of your resume: what’s the story behind it?`,
        }
      : {
          start: 'practice',
          words: 'Start interview practice',
          sentence: `${ANSWERS} Say or type what happened, a question at a time.`,
        };
  else if (next !== undefined) {
    const [first = '', second = ''] = next.sparks;
    main = {
      start: { theme: next.id, question: questionOn(next.id) ?? '' },
      words: `Tell one about ${lowerFirst(next.name)}`,
      sentence: `Next to tell: ${lowerFirst(next.name)}. ${first}, or ${lowerFirst(second)}.`,
    };
  } else
    main = {
      start: 'practice',
      words: 'Start interview practice',
      sentence:
        'Each common question has a story to answer from. More give fillfree more to choose from.',
    };
  const others = (Object.keys(WAYS) as Named[]).filter(
    (way) => way !== main.start && (way !== 'resume' || resume),
  );

  return (
    <PageHead title="Stories" line={line} sentence={main.sentence} picture={picture}>
      <div className={styles['ways']}>
        <Button
          id={startId(base, 'main')}
          variant="cta"
          onPress={() => {
            onStart(main.start, startId(base, 'main'));
          }}
        >
          {main.words}
        </Button>
        <span className={styles['others']}>
          <span className={styles['or']}>or</span>
          {others.map((way) => (
            <Button
              key={way}
              id={startId(base, way)}
              variant="link"
              onPress={() => {
                onStart(way, startId(base, way));
              }}
            >
              {WAYS[way]}
            </Button>
          ))}
        </span>
      </div>
      <p role="status" className={styles['keptSaid']}>
        {said}
      </p>
    </PageHead>
  );
}
