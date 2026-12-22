import { useState, type Ref } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Highlighter } from '../../ui/components/Brand';
import { BrandBoard } from '../../ui/components/BrandBoard';
import { Button } from '../../ui/components/Button';
import { Tally } from '../../ui/components/Tally';
import { HeadWays, PageHead } from '../PageHead';
import { WeekWords } from '../WeekWords';
import type { Card } from './board';
import { CSV_TYPES } from './csv-table';
import {
  COUNTED_WORDS,
  countedOf,
  nextWords,
  offerSentence,
  offerWords,
  type OfferWords,
} from './head-words';
import { firstDayOf, sentInWeek, weekByDay } from './weekly-goal';
import type { HeadGoal } from './WeeklyGoal';

/*
 * The Applications page's head (DESIGN 7, "The Applications head"): how many applications are in
 * play, the soonest next step, the week's sent applications, against the weekly goal where there's
 * one, with the goal's link ending that line, and "Add an application" as the white pill, with
 * "Import a CSV" after "or". The goal's form takes the week's place while it's open.
 */

/**
 * How many times the offers have risen while the head is open, so each new one sweeps the
 * highlighter in again: none as it's first drawn, where they were already there.
 */
function useNewOffers(count: number | undefined): number {
  const [had, setHad] = useState(count);
  const [risen, setRisen] = useState(0);
  if (count !== had) {
    if (had !== undefined && count !== undefined && count > had) setRisen(risen + 1);
    setHad(count);
  }
  return risen;
}

/**
 * The line where an application is at Offer (DESIGN 7, "An offer leads the Applications head"):
 * "an offer from Northwind Freight.", "2 offers, from Northwind Freight and Harbour Ferries.",
 * "3 offers.", the word on the highlighter sweeping in where one has just come.
 */
function OfferLine({ offers, risen }: { offers: OfferWords; risen: number }) {
  const one = offers.count === 1;
  return (
    <>
      {one ? (
        'an '
      ) : (
        <>
          <Tally count={offers.count} />{' '}
        </>
      )}
      <Highlighter key={risen} size="step" {...(risen > 0 ? { sweepAt: 0 } : {})}>
        {one ? 'offer' : 'offers'}
      </Highlighter>
      {offers.whose}.
    </>
  );
}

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
  const offers = typeof shown === 'string' ? undefined : offerWords(shown);
  const risen = useNewOffers(typeof shown === 'string' ? undefined : (offers?.count ?? 0));
  const picture = <BrandBoard />;
  // The line waits for the goal too, so it doesn't change its words once it's read.
  const target = goal === undefined ? 'off' : goal.goal;
  if (shown === 'loading' || target === undefined)
    return <PageHead title="Applications" counting band />;

  const ways = () =>
    onAdd === undefined && onImport === undefined ? undefined : (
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
        {...(onImport === undefined
          ? {}
          : {
              others: (
                <FileTrigger acceptedFileTypes={CSV_TYPES} onSelect={onImport}>
                  <Button
                    variant="link"
                    {...(importButton === undefined ? {} : { ref: importButton })}
                  >
                    Import a CSV
                  </Button>
                </FileTrigger>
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
        sentence="Applications you send with fillfree show up here by themselves."
        picture={picture}
      >
        {ways()}
      </PageHead>
    );
  // The board can't be read: it says so in the body, and the head keeps only its ways.
  if (shown === 'unread')
    return (
      <PageHead title="Applications" band>
        {ways()}
      </PageHead>
    );
  const set = typeof target === 'number' ? target : null;
  const sent = sentInWeek(shown, now, firstDay);
  const days = weekByDay(shown, now, firstDay);
  const { counted, count } = countedOf(shown);
  return (
    <PageHead
      title="Applications"
      line={
        offers === undefined ? (
          <>
            <Highlighter size="step">
              <Tally count={count} />
            </Highlighter>{' '}
            {COUNTED_WORDS[counted]}.
          </>
        ) : (
          <OfferLine offers={offers} risen={risen} />
        )
      }
      sentence={
        offers === undefined
          ? nextWords(shown, now, counted)
          : offerSentence(shown, now, offers.more)
      }
      progress={{
        words: <WeekWords sent={sent} goal={set} />,
        bar: set === null ? undefined : { done: sent, of: set },
        days,
        link: goal?.link,
        form: goal?.form,
      }}
      band
    >
      {ways()}
    </PageHead>
  );
}
