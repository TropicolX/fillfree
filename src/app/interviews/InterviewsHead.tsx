import { Highlighter } from '../../ui/components/Brand';
import { BrandMonth } from '../../ui/components/BrandMonth';
import { Button, ButtonLink } from '../../ui/components/Button';
import { readyHeadWords, readyOf } from '../applications/get-ready';
import { HeadWays, PageHead } from '../PageHead';
import { settingsAt } from '../router';
import {
  CALENDAR_READ,
  DONE_WHEN,
  headSentence,
  lineOf,
  NO_CALENDAR,
  type Waiting,
} from './head-words';
import type { Listed } from './interviews-read';

/*
 * The Interviews page's head (DESIGN 7, "The Interviews head"): how many interviews are coming up,
 * as the rail counts them, else how many the page shows from the last 30 days; the soonest on an
 * application named, and "Get ready for it" as the white pill, opening that one's checklist, with
 * "Add an interview" after "or"; with none, "Add a calendar" where they have none, else "Add an
 * interview". Over the pill, how far that one's "Get ready" has come, its steps
 * as a bar's segments ("A head says how far you've come"); once they're all ticked the line says
 * "Ready for it" and the pill "Look it over", opening the same. With nothing at all to show, it's
 * the page's empty state.
 */

/** Settings, opened at its "Calendars". */
export const ADD_CALENDAR = settingsAt('jobs', 'calendars');

/** What the head is about, once the interviews are read. */
export interface HeadRead extends Waiting {
  /** How many aren't over yet, on the board or not. */
  coming: number;
  /** How many the page shows that are over, from the last 30 days, on the board or not. */
  done: number;
  /** The soonest not over on an application. */
  next: Listed | undefined;
  /** Whether there's nothing at all to show. */
  empty: boolean;
}

export function InterviewsHead({
  shown,
  now,
  onReady,
  onAdd,
}: {
  /** The interviews while they're read, when they can't be, or what's read. */
  shown: 'loading' | 'unread' | HeadRead;
  now: number;
  /** Opens the next one's "Get ready". */
  onReady: () => void;
  /** Opens "Add an interview". */
  onAdd: () => void;
}) {
  const picture = <BrandMonth />;
  if (shown === 'loading') return <PageHead title="Interviews" counting band />;
  // They can't be read: the body says so.
  if (shown === 'unread') return <PageHead title="Interviews" band />;

  const { coming, done, next, unplaced, calendars, empty } = shown;
  const byHand = (variant: 'cta' | 'link') => (
    <Button variant={variant} onPress={onAdd}>
      Add an interview
    </Button>
  );
  const ready = next && readyOf(next.interview);
  const ways =
    next !== undefined ? (
      <HeadWays
        main={
          <Button variant="cta" onPress={onReady}>
            {ready !== undefined && ready.done >= ready.of ? 'Look it over' : 'Get ready for it'}
          </Button>
        }
        others={byHand('link')}
      />
    ) : calendars === 0 ? (
      <HeadWays
        main={
          <ButtonLink variant="cta" href={ADD_CALENDAR}>
            Add a calendar
          </ButtonLink>
        }
        others={byHand('link')}
      />
    ) : (
      // The sentence's "Add it" is about those under "Not on your board", so this stays quiet then.
      <HeadWays main={byHand(unplaced > 0 ? 'link' : 'cta')} />
    );

  if (empty)
    return (
      <PageHead
        title="Interviews"
        line={
          <>
            no interviews <Highlighter size="step">yet.</Highlighter>
          </>
        }
        sentence={calendars === 0 ? NO_CALENDAR : CALENDAR_READ}
        picture={picture}
      >
        {ways}
      </PageHead>
    );
  const { number, words } = lineOf(coming, done);
  const sentence = headSentence(next, shown, now);
  return (
    <PageHead
      title="Interviews"
      line={
        <>
          <Highlighter size="step">{number}</Highlighter> {words}
        </>
      }
      sentence={coming > 0 ? sentence : `${DONE_WHEN} ${sentence}`}
      progress={ready && { words: readyHeadWords(ready), bar: ready }}
      band
    >
      {ways}
    </PageHead>
  );
}
