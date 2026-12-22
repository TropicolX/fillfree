import type { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { STORY_THEMES, type StoryTheme } from '../../questions/themes';
import { Highlighter } from '../../ui/components/Brand';
import { BrandDeck } from '../../ui/components/BrandDeck';
import { Button } from '../../ui/components/Button';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { HeadWays, PageHead } from '../PageHead';
import { coveredCount, nextToTell } from './next-to-tell';
import { lowerFirst } from './WayIn';
import styles from './stories.module.css';
import { figure } from '../../lib/written-in';

/*
 * The Stories page's head (DESIGN 7, "The Stories head"): how many of the common questions have a
 * story to answer from, the one to tell next, and the ways to add stories, the main one as the
 * white pill and the others after "or": as links on a first visit, and once there are stories,
 * under one link, "Bring one in", that opens a menu of them (DESIGN 7, "Heads that step back once
 * learned").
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
  'From your stories, fillfree answers “tell us about a time” questions in your words.';

/** The id of the control that starts `start`, from the page's own id, for focus to come back to. */
export const startId = (base: string, start: Named | 'main' | 'bring' | StoryTheme): string =>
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
  if (kept === undefined || resume === undefined) return <PageHead title="Stories" counting band />;

  const covered = coveredCount(kept);
  const next = nextToTell(kept);
  const line =
    kept.length === 0 ? (
      <>
        tell it <Highlighter size="step">once.</Highlighter>
      </>
    ) : (
      <>
        <Highlighter size="step">
          {figure(covered)} of {figure(STORY_THEMES.length)}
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
  // Known by the time there are stories, so folded under one link; one alone stays a link, as a
  // menu of one would only hide it.
  const bring = startId(base, 'bring');
  const folded =
    kept.length > 0 && others.length > 1 ? (
      <MenuTrigger>
        <Button id={bring} variant="link">
          Bring one in
        </Button>
        <Menu
          label="Bring one in"
          items={others.map((way) => ({ id: way, label: WAYS[way] }))}
          onAction={(picked) => {
            const way = others.find((each) => each === picked);
            if (way !== undefined) onStart(way, bring);
          }}
        />
      </MenuTrigger>
    ) : undefined;

  return (
    <PageHead
      title="Stories"
      line={line}
      sentence={main.sentence}
      picture={picture}
      band={kept.length > 0}
    >
      <HeadWays
        main={
          <Button
            id={startId(base, 'main')}
            variant="cta"
            onPress={() => {
              onStart(main.start, startId(base, 'main'));
            }}
          >
            {main.words}
          </Button>
        }
        others={
          folded ??
          others.map((way) => (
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
          ))
        }
      />
      <p role="status" className={styles['keptSaid']}>
        {said}
      </p>
    </PageHead>
  );
}
