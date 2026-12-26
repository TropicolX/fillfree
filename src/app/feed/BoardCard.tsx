import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Button as AriaButton,
  ToggleButton,
  ToggleButtonGroup,
  VisuallyHidden,
} from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import type { BoardIndex } from '../../job-board/places';
import { figure } from '../../lib/written-in';
import { Asked, ForYou } from '../../ui/components/Asked';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { ChipCheck } from '../../ui/components/ChipCheck';
import tap from '../../ui/components/tap-card.module.css';
import styles from './board-card.module.css';
import { firstPlaces, samePlaces, withPicked, type PlaceOffered } from './board-places';
import { Chevron } from './FilterPill';
import { PlacesPopover } from './PlacesPopover';
import type { BoardFiles } from './use-board-files';
import { useTicks } from './use-ticks';

/*
 * The one question before the job board's jobs are listed (DESIGN 7, "The job board on the Jobs
 * page"): which countries they'd work in, theirs ticked already, or everywhere, each with how many
 * jobs it has. It stays until the files of the ones they chose are here, so the jobs come in as it
 * goes.
 */

/** As many places held as there'll be: the countries, everywhere, and the way to the rest. */
const HELD = [0, 1, 2, 3, 4, 5, 6, 7];

export function BoardCard({
  index,
  theirs,
  files,
  onChoose,
  onNotNow,
  again,
  onGone,
}: {
  /** What there is to choose from: none until it's been downloaded. */
  index: BoardIndex | undefined;
  /** Where they can work already. */
  theirs: readonly string[];
  /** The files of the countries they chose, on their way, or couldn't be had: none until then. */
  files: BoardFiles | undefined;
  onChoose: (places: readonly string[]) => void;
  onNotNow: () => void;
  /** Asks for the files that couldn't be had again. */
  again: () => void;
  /** Told as it goes, and whether the keyboard was in it. */
  onGone: (hadFocus: boolean) => void;
}) {
  const title = useId();
  const whole = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const here = whole.current;
    // Still in the page as this runs, and what has the focus with it.
    return () => {
      onGone(here?.contains(document.activeElement) === true);
    };
  }, [onGone]);
  const [own, setOwn] = useState<readonly string[]>();
  // The ones offered, as they are once some were picked in the full list. Unticked here, one stays.
  const [offered, setOffered] = useState<readonly PlaceOffered[]>();
  const [none, setNone] = useState(false);
  const first = index && firstPlaces(index, theirs);
  const ticked = own ?? first?.ticked ?? [];
  const chips = offered ?? first?.offered ?? [];
  const [chosen, setChosen] = useState<readonly string[]>([]);
  // With others ticked since, there's something else to ask for.
  const failed = files === 'failed' && samePlaces(chosen, ticked);
  const getting = files === 'coming';
  const setTicked = (places: readonly string[]) => {
    setOwn(places);
    setNone(false);
  };
  const tick = useTicks(ticked, setTicked);

  return (
    <section
      ref={whole}
      className={`${card['card'] ?? ''} ${styles['card'] ?? ''}`}
      data-ground="attention"
      data-glide
      data-fades-out
      aria-labelledby={title}
    >
      <div className={styles['asks']}>
        <ForYou>Software jobs</ForYou>
        <Asked id={title}>Where would you work?</Asked>
        <p className={styles['says']}>
          {index === undefined
            ? 'Read from the employers’ own job boards.'
            : `${figure(index.jobs)} open now, read from the employers’ own job boards.`}
        </p>
      </div>
      {index === undefined ? (
        <>
          <VisuallyHidden role="status">Getting the countries</VisuallyHidden>
          <div className={styles['chips']} aria-hidden="true">
            {HELD.map((each) => (
              <span key={each} className={styles['held']} />
            ))}
          </div>
        </>
      ) : (
        <div className={styles['chips']} inert={getting}>
          <ToggleButtonGroup
            aria-labelledby={title}
            className={styles['group']}
            selectionMode="multiple"
            selectedKeys={ticked}
            onSelectionChange={tick}
          >
            {chips.map(({ id, name, jobs }) => (
              <ToggleButton key={id} id={id} className={tap['chip']}>
                <ChipCheck />
                <span>{name}</span>
                <span className={styles['jobs']}>
                  {figure(jobs)}
                  <VisuallyHidden elementType="span">
                    {jobs === 1 ? ' job' : ' jobs'}
                  </VisuallyHidden>
                </span>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <PlacesPopover
            index={index}
            chosen={ticked}
            onChoose={(picked) => {
              setOffered(withPicked(index, chips, picked));
              // None is what they left, and nothing to give back.
              if (picked.length === 0) setTicked(picked);
              else tick(picked);
            }}
          >
            <AriaButton className={styles['more']}>
              More countries
              <Chevron />
            </AriaButton>
          </PlacesPopover>
        </div>
      )}
      {none && (
        <p role="alert" className={tap['error']}>
          Tick a country first.
        </p>
      )}
      {failed && <Failure error={ERRORS.boardUnreached} step="jobs" className={tap['error']} />}
      <div className={styles['ways']}>
        {failed ? (
          <Button variant="primary" onPress={again}>
            Try again
          </Button>
        ) : (
          <Button
            variant="primary"
            isDisabled={index === undefined}
            isPending={getting}
            onPress={() => {
              setChosen(ticked);
              if (ticked.length === 0) setNone(true);
              else onChoose(ticked);
            }}
          >
            {getting ? 'Getting the jobs…' : 'Show the jobs'}
          </Button>
        )}
        {!getting && (
          <Button variant="link" onPress={onNotNow}>
            Not now
          </Button>
        )}
        <p className={styles['private']}>
          They’re matched to your profile in this browser, so your profile isn’t sent.
        </p>
      </div>
    </section>
  );
}
