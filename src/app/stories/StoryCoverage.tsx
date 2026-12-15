import type { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { coverage, type StoryTheme } from '../../questions/themes';
import { Button } from '../../ui/components/Button';
import { startId } from './StoriesHead';
import styles from './stories.module.css';

/*
 * The common questions the person's stories cover (SPEC 4.14's "coverage of common
 * question kinds": "leadership ✓, a mistake ✗"): the seven themes, each with how many stories on
 * it fillfree may use. A theme with none offers "Tell one", which asks its interview question in
 * the page's place, as the head's ways in do; a story kept there is on that theme, so its row is
 * covered once the bank has it.
 */

const check = (
  <svg className={styles['tick']} viewBox="0 0 24 24" strokeWidth="3">
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const counted = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** How many stories are on a theme: those fillfree may use, else those kept private, else none. */
const countWords = (stories: number, hidden: number): string =>
  stories > 0
    ? counted(stories, 'story', 'stories')
    : hidden > 0
      ? counted(hidden, 'private story', 'private stories')
      : 'None yet';

/** The id of the section's title, where the keyboard goes back to once a "Tell one" is gone. */
export const commonId = (base: string): string => `${base}-common`;

export function StoryCoverage({
  kept,
  base,
  onTell,
}: {
  /** The person's stories, as the bank has them now. */
  kept: readonly BankEntry[];
  /** The page's own id, that each "Tell one"'s id is made from, and the title's. */
  base: string;
  /** A theme's question is to be asked, started by the control with id `from`. */
  onTell: (theme: StoryTheme, question: string, from: string) => void;
}) {
  const themes = coverage(kept);
  const covered = themes.filter(({ stories }) => stories > 0).length;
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
      <ul className={styles['themes']}>
        {themes.map(({ theme, name, stories, private: hidden }) => {
          const question = questionOn(theme);
          const tell = startId(base, theme);
          return (
            <li key={theme} className={styles['theme']}>
              <span className={styles['marker']} data-covered={stories > 0} aria-hidden="true">
                {stories > 0 && check}
              </span>
              <span className={styles['about']}>
                <span id={`${tell}-name`} className={styles['themeName']}>
                  {name}
                </span>
                <span className={styles['meta']}>{countWords(stories, hidden)}</span>
                {stories === 0 && question !== undefined && (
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
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
