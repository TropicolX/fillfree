import { useEffect, useId, useRef, useState } from 'react';
import type { BankEntry, StoryFields } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import { coverage, STORY_THEMES, type StoryTheme } from '../../questions/themes';
import { Button } from '../../ui/components/Button';
import type { Speech } from '../../ui/components/SayIt';
import { Practice } from './Practice';
import styles from './stories.module.css';

/*
 * The common questions the person's stories cover (SPEC 4.14's "coverage of common
 * question kinds": "leadership ✓, a mistake ✗"): the seven themes, each with how many stories on
 * it fillfree may use. A theme with none offers "Tell one", which asks its interview question in
 * place of the section, as "Add a story"'s ways in do; a story kept there is on that theme, so its
 * row is covered once the bank has it.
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

export function StoryCoverage({
  kept,
  hear,
  keep,
  speech,
}: {
  /** The person's stories, as the bank has them now. */
  kept: readonly BankEntry[];
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech: Speech | undefined;
}) {
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [telling, setTelling] = useState<StoryTheme>();
  const [said, setSaid] = useState('');
  // The theme just told, and whether a story was kept: back from it, the keyboard goes to its
  // "Tell one", or to the title where that's gone as the theme is covered now.
  const left = useRef<{ theme: StoryTheme; kept: boolean }>(undefined);
  const tellId = (theme: StoryTheme) => `${heading}-${theme}`;
  useEffect(() => {
    const was = left.current;
    if (telling !== undefined || was === undefined) return;
    left.current = undefined;
    const again = was.kept ? null : document.getElementById(`${heading}-${was.theme}`);
    (again ?? title.current)?.focus();
  }, [telling, heading]);

  const question = telling === undefined ? undefined : questionOn(telling);
  if (telling !== undefined && question !== undefined) {
    const name = STORY_THEMES.find(({ id }) => id === telling)?.name ?? '';
    return (
      <Practice
        title="Common questions"
        questions={[question]}
        hear={hear}
        keep={keep}
        speech={speech}
        onDone={(count) => {
          left.current = { theme: telling, kept: count > 0 };
          setSaid(
            count > 0 ? `Kept a story about ${name.charAt(0).toLowerCase()}${name.slice(1)}.` : '',
          );
          setTelling(undefined);
        }}
      />
    );
  }

  const themes = coverage(kept);
  const covered = themes.filter(({ stories }) => stories > 0).length;
  return (
    <section className={styles['coverage']} aria-labelledby={heading}>
      <div className={styles['head']}>
        <h2 id={heading} ref={title} tabIndex={-1} className={styles['title']}>
          Common questions
          <span className={styles['count']}>
            {covered.toLocaleString()} of {themes.length.toLocaleString()}
          </span>
        </h2>
        <p role="status" className={styles['said']}>
          {said}
        </p>
      </div>
      <p className={styles['note']}>
        What interviewers and forms ask about most. With a story on each, fillfree has one to answer
        from. Private stories aren’t used.
      </p>
      <ul className={styles['themes']}>
        {themes.map(({ theme, name, stories, private: hidden }) => (
          <li key={theme} className={styles['theme']}>
            <span className={styles['marker']} data-covered={stories > 0} aria-hidden="true">
              {stories > 0 && check}
            </span>
            <span className={styles['about']}>
              <span id={`${tellId(theme)}-name`} className={styles['themeName']}>
                {name}
              </span>
              <span className={styles['meta']}>{countWords(stories, hidden)}</span>
              {stories === 0 && questionOn(theme) !== undefined && (
                <Button
                  id={tellId(theme)}
                  variant="link"
                  aria-describedby={`${tellId(theme)}-name`}
                  onPress={() => {
                    setSaid('');
                    setTelling(theme);
                  }}
                >
                  Tell one
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
