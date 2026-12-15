import type { Ref } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { BrandMonth } from '../../ui/components/BrandMonth';
import { Button, ButtonLink } from '../../ui/components/Button';
import { HeadWays, PageHead } from '../PageHead';
import { hrefOf } from '../router';
import { CALENDAR_READ, comingWords, headSentence, NO_CALENDAR } from './head-words';
import type { Listed } from './interviews-read';

/*
 * The Interviews page's head (DESIGN 7, "The Interviews head"): how many interviews are coming up,
 * as the rail counts them, the soonest on an application named, and "Get ready for it" as the white
 * pill, opening that one's checklist, with "Add a calendar" after "or". With nothing at all to
 * show, it's the page's empty state.
 */

/** Settings, opened at its "Calendars". */
export const ADD_CALENDAR = `${hrefOf('settings')}?focus=calendars`;

/** What the head is about, once the interviews are read. */
export interface HeadRead {
  /** How many aren't over yet, on the board or not. */
  coming: number;
  /** The soonest not over on an application. */
  next: Listed | undefined;
  /** How many "Not on your board" shows. */
  unplaced: number;
  /** How many calendars are added. */
  calendars: number;
  /** Whether there's nothing at all to show. */
  empty: boolean;
}

export function InterviewsHead({
  shown,
  now,
  onReady,
  readyButton,
}: {
  /** The interviews while they're read, when they can't be, or what's read. */
  shown: 'loading' | 'unread' | HeadRead;
  now: number;
  /** Opens the next one's "Get ready". */
  onReady: () => void;
  /** "Get ready for it", for focus to come back to. */
  readyButton?: Ref<HTMLButtonElement>;
}) {
  const picture = <BrandMonth />;
  if (shown === 'loading') return <PageHead title="Interviews" counting picture={picture} />;
  // They can't be read: the body says so.
  if (shown === 'unread') return <PageHead title="Interviews" picture={picture} />;

  const { coming, next, unplaced, calendars, empty } = shown;
  const calendar = (variant: 'cta' | 'link') => (
    <ButtonLink variant={variant} href={ADD_CALENDAR}>
      Add a calendar
    </ButtonLink>
  );
  const ways =
    next !== undefined ? (
      <HeadWays
        main={
          <Button
            variant="cta"
            onPress={onReady}
            {...(readyButton === undefined ? {} : { ref: readyButton })}
          >
            Get ready for it
          </Button>
        }
        others={calendar('link')}
      />
    ) : (
      calendars === 0 && <HeadWays main={calendar('cta')} />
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
        {ways === false ? undefined : ways}
      </PageHead>
    );
  return (
    <PageHead
      title="Interviews"
      line={
        <>
          <Highlighter size="step">{comingWords(coming)}</Highlighter> coming up.
        </>
      }
      sentence={headSentence(next, unplaced, calendars, now)}
      picture={picture}
    >
      {ways === false ? undefined : ways}
    </PageHead>
  );
}
