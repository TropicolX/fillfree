import type { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { coverage, STORY_THEMES, type StoryTheme } from '../../questions/themes';
import { Button } from '../../ui/components/Button';
import { Segments, type StepState } from '../../ui/components/Progress';
import { hrefOf } from '../router';
import { nextToTell } from './next-to-tell';
import { startId } from './StoriesHead';
import { storyRow } from './story-rows';
import styles from './stories.module.css';
import ways from '../../ui/components/row-ways.module.css';

/*
 * The common questions the person's stories cover (SPEC 4.14's "coverage of common
 * question kinds": "leadership ✓, a mistake ✗"; DESIGN 7, "The Stories head", step (b)): a bar of
 * how many are covered, then the seven as cards. A covered one shows its newest story; an open one
 * an example of what to tell and "Tell one", which asks its interview question in the page's
 * place, as the head's ways in do; the next to tell is marked "Next", as the head's pill tells it.
 * Only the next one's "Tell one" is always in sight; the others show on their card's hover or
 * focus, so the grid isn't a column of the same words under the head's own "Tell one about …".
 */

const check = (
  <svg className={styles['tick']} viewBox="0 0 24 24" strokeWidth="3">
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const counted = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** A segment a question: done for each covered, then the next while one is open, then the rest. */
export const segmentsOf = (covered: number, total: number): StepState[] =>
  Array.from({ length: total }, (_, at) =>
    at < covered ? 'done' : at === covered ? 'current' : 'upcoming',
  );

/** The id of the section's title, where the keyboard goes back to once a "Tell one" is gone. */
export const commonId = (base: string): string => `${base}-common`;

export function StoryCoverage({
  kept,
  base,
  before,
  onTell,
}: {
  /** The person's stories, as the bank has them now, newest first. */
  kept: readonly BankEntry[];
  /** The page's own id, that each "Tell one"'s id is made from, and the title's. */
  base: string;
  /** How many were covered before the last way in, so one it covered fills in its segment. */
  before?: number | undefined;
  /** A theme's question is to be asked, started by the control with id `from`. */
  onTell: (theme: StoryTheme, question: string, from: string) => void;
}) {
  const themes = coverage(kept);
  const covered = themes.filter(({ stories }) => stories > 0).length;
  const next = nextToTell(kept)?.id;
  const filling = before !== undefined && covered > before ? covered - 1 : undefined;
  return (
    <section className={styles['coverage']} aria-labelledby={commonId(base)}>
      <h2 id={commonId(base)} tabIndex={-1} className={styles['title']}>
        Common questions
        <span className={styles['count']}>
          {covered.toLocaleString()} of {themes.length.toLocaleString()}
        </span>
      </h2>
      <p className={styles['note']}>
        What interviewers and forms ask about most. With a story on each, fillfree has one to answer
        from. Private stories aren’t used.
      </p>
      <Segments
        states={segmentsOf(covered, themes.length)}
        {...(filling === undefined ? {} : { filling })}
      />
      <ul className={styles['themes']}>
        {themes.map(({ theme, name, stories, private: hidden }) => {
          const question = questionOn(theme);
          const tell = startId(base, theme);
          const on = kept.filter((entry) => !entry.private && entry.questionKinds.includes(theme));
          const [newest] = on;
          const mark = stories > 0 ? 'covered' : theme === next ? 'next' : 'open';
          return (
            <li
              key={theme}
              className={`${styles['theme'] ?? ''} ${ways['row'] ?? ''}`}
              data-mark={mark}
            >
              <span className={styles['themeHead']}>
                <span className={styles['marker']} data-mark={mark} aria-hidden="true">
                  {mark === 'covered' && check}
                </span>
                <span id={`${tell}-name`} className={styles['themeName']}>
                  {name}
                </span>
                {mark === 'next' && <span className={styles['next']}>Next</span>}
              </span>
              {newest === undefined ? (
                <>
                  <span className={styles['meta']}>
                    {hidden > 0
                      ? counted(hidden, 'private story', 'private stories')
                      : STORY_THEMES.find(({ id }) => id === theme)?.sparks[0]}
                  </span>
                  {question !== undefined && (
                    <span
                      className={
                        mark === 'next'
                          ? styles['tell']
                          : `${styles['tell'] ?? ''} ${ways['later'] ?? ''}`
                      }
                    >
                      <Button
                        id={tell}
                        variant="link"
                        aria-describedby={`${tell}-name`}
                        onPress={() => {
                          onTell(theme, question, tell);
                        }}
                      >
                        Tell one
                      </Button>
                    </span>
                  )}
                </>
              ) : (
                <span className={styles['coveredBy']}>
                  <a className={styles['newest']} href={hrefOf('stories', newest.id)}>
                    {storyRow(newest).title}
                  </a>
                  {on.length > 1 && (
                    <span className={styles['meta']}>
                      and {(on.length - 1).toLocaleString()} more
                    </span>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
