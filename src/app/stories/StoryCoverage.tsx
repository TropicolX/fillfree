import type { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { coverage, STORY_THEMES, type StoryTheme } from '../../questions/themes';
import { Button } from '../../ui/components/Button';
import { TargetBar } from '../../ui/components/Progress';
import { hrefOf } from '../router';
import { nextToTell } from './next-to-tell';
import { startId } from './StoriesHead';
import { storyRow } from './story-rows';
import styles from './stories.module.css';
import { Tick } from './Tick';
import ways from '../../ui/components/row-ways.module.css';
import { figure } from '../../lib/written-in';

/*
 * The common questions the person's stories cover (SPEC 4.14's "coverage of common
 * question kinds": "leadership ✓, a mistake ✗"; DESIGN 7, "The Stories head", step (b)): the
 * count with its own bar beside it, filled from the left, then the seven as cards. A covered one shows
 * its newest story; an open one an example of what to tell and "Tell one", which asks its interview
 * question in the page's place, as the head's ways in do; the next to tell is marked "Next", as the
 * head's pill tells it, and comes first, twice as wide, so seven cards fill their rows. One just
 * covered, by a way in or on a story's own page, shows it the first time the page can: its check
 * pops as its segment fills, one after another where there are several.
 * Only the next one's "Tell one" is always in sight; the others show on their card's hover or
 * focus, so the grid isn't a column of the same words under the head's own "Tell one about …".
 */

const counted = (count: number, one: string, many: string) =>
  `${figure(count)} ${count === 1 ? one : many}`;

type Mark = 'covered' | 'next' | 'open';

/** A card's mark: covered where a story fillfree may use is on it, else next or open. */
const markOf = (
  { theme, stories }: { theme: StoryTheme; stories: number },
  next: StoryTheme | undefined,
): Mark => (stories > 0 ? 'covered' : theme === next ? 'next' : 'open');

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
  /** Which were covered before the last way in or story opened, so one covered since shows it. */
  before?: readonly StoryTheme[] | undefined;
  /** A theme's question is to be asked, started by the control with id `from`. */
  onTell: (theme: StoryTheme, question: string, from: string) => void;
}) {
  const next = nextToTell(kept)?.id;
  // The next to tell first, as it's where they start; the rest in the list's order.
  const cards = coverage(kept)
    .map((each) => ({ ...each, mark: markOf(each, next) }))
    .sort((one, other) => Number(other.mark === 'next') - Number(one.mark === 'next'));
  const covered = cards.filter(({ mark }) => mark === 'covered').length;
  // Those just covered, in the cards' order, each with a segment of the bar's last ones.
  const fresh = cards.flatMap(({ theme, mark }) =>
    before !== undefined && mark === 'covered' && !before.includes(theme) ? [theme] : [],
  );
  return (
    <section className={styles['coverage']} aria-labelledby={commonId(base)}>
      <div className={styles['commonHead']}>
        <h2 id={commonId(base)} tabIndex={-1} className={styles['title']}>
          Common questions
          <span className={styles['count']}>
            {figure(covered)} of {figure(cards.length)}
          </span>
        </h2>
        {/* The count's own picture, not a map of the cards under it. */}
        <span className={styles['strip']}>
          <TargetBar
            done={covered}
            of={cards.length}
            filling={fresh.map((_, at) => covered - fresh.length + at)}
          />
        </span>
      </div>
      <p className={styles['note']}>
        What interviewers and forms ask about most. With a story on each, fillfree has one to answer
        from. Private stories aren’t used.
      </p>
      <ul className={styles['themes']}>
        {cards.map(({ theme, name, private: hidden, mark }) => {
          const question = questionOn(theme);
          const tell = startId(base, theme);
          const on = kept.filter((entry) => !entry.private && entry.questionKinds.includes(theme));
          const [newest] = on;
          return (
            <li
              key={theme}
              className={`${styles['theme'] ?? ''} ${ways['row'] ?? ''}`}
              data-mark={mark}
            >
              <span className={styles['themeHead']}>
                <span className={styles['marker']} data-mark={mark} aria-hidden="true">
                  {mark === 'covered' && (
                    <Tick pops={fresh.includes(theme)} at={fresh.indexOf(theme)} />
                  )}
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
                    <span data-words>{storyRow(newest).title}</span>
                  </a>
                  {on.length > 1 && (
                    <span className={styles['meta']}>and {figure(on.length - 1)} more</span>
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
