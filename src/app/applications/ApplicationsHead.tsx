import { useState, type ReactNode, type Ref } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Highlighter } from '../../ui/components/Brand';
import { BrandBoard } from '../../ui/components/BrandBoard';
import { Button } from '../../ui/components/Button';
import { HeadWays, PageHead } from '../PageHead';
import type { Card } from './board';
import { CSV_TYPES } from './csv-table';
import { COUNTED_WORDS, countedOf, nextWords, weekWords } from './head-words';
import { firstDayOf, sentInWeek } from './weekly-goal';
import type { HeadGoal } from './WeeklyGoal';

/*
 * The Applications page's head (DESIGN 7, "The Applications head"): how many applications are in
 * play, the soonest next step, the week's sent applications against the weekly goal where there's
 * one, and "Add an application" as the white pill, with "Import a CSV" and the goal's link after
 * "or". The goal's form takes the ways' place while it's open.
 */

/** What the head is about: the board while it's read, none at all, or every application. */
export type HeadShown = 'loading' | 'empty' | 'unread' | readonly Card[];

export function ApplicationsHead({
  shown,
  now,
  goal,
  onAdd,
  addButton,
  onImport,
  importButton,
}: {
  shown: HeadShown;
  now: number;
  /** The weekly goal, its link and its form; without it, the week is counted on its own. */
  goal?: HeadGoal | undefined;
  /** Opens "Add an application". */
  onAdd?: (() => void) | undefined;
  /** "Add an application", for focus to go back to once one added is taken off again. */
  addButton?: Ref<HTMLButtonElement>;
  /** Reads the file chosen to import. */
  onImport?: ((files: FileList | null) => void) | undefined;
  /** "Import a CSV", for focus to go back to once an import is on the board, or taken off. */
  importButton?: Ref<HTMLButtonElement>;
}) {
  const [firstDay] = useState(() => firstDayOf());
  const picture = <BrandBoard />;
  // The line waits for the goal too, so it doesn't change its words once it's read.
  const target = goal === undefined ? 'off' : goal.goal;
  if (shown === 'loading' || target === undefined)
    return <PageHead title="Applications" counting picture={picture} />;

  const ways = (link?: ReactNode) =>
    onAdd === undefined && onImport === undefined && link === undefined ? undefined : (
      <HeadWays
        main={
          onAdd !== undefined && (
            <Button
              variant="cta"
              onPress={onAdd}
              {...(addButton === undefined ? {} : { ref: addButton })}
            >
              Add an application
            </Button>
          )
        }
        {...(onImport === undefined && link === undefined
          ? {}
          : {
              others: (
                <>
                  {onImport !== undefined && (
                    <FileTrigger acceptedFileTypes={CSV_TYPES} onSelect={onImport}>
                      <Button
                        variant="link"
                        {...(importButton === undefined ? {} : { ref: importButton })}
                      >
                        Import a CSV
                      </Button>
                    </FileTrigger>
                  )}
                  {link}
                </>
              ),
            })}
      />
    );

  if (shown === 'empty')
    return (
      <PageHead
        title="Applications"
        line={
          <>
            no applications <Highlighter size="step">yet.</Highlighter>
          </>
        }
        sentence="Every application fillfree helps with lands here, and you can add your own."
        picture={picture}
      >
        {ways()}
      </PageHead>
    );
  // The board can't be read: it says so in the body, and the head keeps only its ways.
  if (shown === 'unread')
    return (
      <PageHead title="Applications" picture={picture}>
        {ways()}
      </PageHead>
    );
  const set = typeof target === 'number' ? target : null;
  const sent = sentInWeek(shown, now, firstDay);
  const week = weekWords(sent, set);
  const { counted, count } = countedOf(shown);
  return (
    <PageHead
      title="Applications"
      line={
        <>
          <Highlighter size="step">{count.toLocaleString()}</Highlighter> {COUNTED_WORDS[counted]}.
        </>
      }
      sentence={nextWords(shown, now, counted)}
      progress={
        week === undefined
          ? undefined
          : { words: week, bar: set === null ? undefined : { done: sent, of: set } }
      }
      picture={picture}
    >
      {goal?.form ?? ways(goal?.link)}
    </PageHead>
  );
}
