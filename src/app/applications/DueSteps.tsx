import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ERRORS, withCode, type ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { useGlide } from '../../ui/components/Glide';
import { showToast } from '../../ui/components/Toast';
import { hrefOf } from '../router';
import type { ApplicationChanges } from './application-changes';
import type { Card } from './board';
import { applicationWords, byDay, DUE_SHOWN, dueAcross, type DueStep } from './due-steps';
import { LEAVING, useHeld } from './held';
import { dueOf } from './next-steps';
import { StepDay } from './StepDay';
import steps from './application.module.css';
import board from './board.module.css';
import styles from './due-steps.module.css';
import { DOT } from '../../lib/text';

/*
 * "Next steps" on the Applications page (SPEC 4.11; DESIGN 7, "Next steps, reminders and a
 * weekly goal"): every step not done that has a day, across applications, the soonest first, each
 * ticked here as on its application's page, with its day and the application it's for, a link to
 * its page. A step ticked stays in its row a moment, ticked, then leaves with a toast and "Undo".
 * Five show, the rest behind "Show all", with how many there are. Not there with none due as the
 * page opens.
 */

/**
 * Whether an address that named the section has had its one showing this visit: brought into
 * view, or shown with nothing due, so coming back to the page later doesn't move focus.
 */
let shownForAddress = false;

/** A new visit, for tests: the next showing opened for the section acts on it again. */
export function forgetShownForAddress(): void {
  shownForAddress = false;
}

/** Where focus goes once the list changes: to a step, or to the row in a step's place. */
interface Follow {
  id: string;
  /** Whether the list shows what was done to it. */
  shows: (listed: readonly DueStep[]) => boolean;
  /** The row it stood at, whose step takes focus in its place. */
  at?: number;
}

export function DueSteps({
  cards,
  now,
  changes,
  opensHere = false,
}: {
  cards: readonly Card[];
  now: number;
  changes: Pick<ApplicationChanges, 'replace'>;
  /**
   * The page was opened for this section (a reminder of several steps due): with steps due as it
   * first shows, it's brought into view, its heading with the keyboard, once a visit.
   */
  opensHere?: boolean;
}) {
  const heading = useId();
  const named = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // A step that leaves closes its rows up, and the sections under them, as more shown open them.
  useGlide();
  const [all, setAll] = useState(false);
  const [failed, setFailed] = useState<ErrorEntry>();
  const follow = useRef<Follow>(undefined);
  const shown = useContext(ShownAt);
  const due = dueAcross(cards);
  // Each step ticked a moment ago stays in its row, ticked, until its moment ends; unticked in it,
  // it stays until the list has it again.
  const { held, hold, keep, release } = useHeld<DueStep>((id) =>
    due.some((each) => each.step.id === id),
  );
  const listed = [
    ...due,
    ...[...held.values()]
      .map(({ shown }) => shown)
      .filter(({ step }) => !due.some((each) => each.step.id === step.id)),
  ].sort(byDay);
  // Once shown, there for the visit: the last one ticked leaves its heading, for focus and Undo.
  const [opened, setOpened] = useState(listed.length > 0);
  if (!opened && listed.length > 0) setOpened(true);
  // Decided as it first shows: one falling due later doesn't take the keyboard from where they are.
  const [called] = useState(() => opensHere && listed.length > 0 && !shownForAddress);

  useEffect(() => {
    // The address has its one showing, with steps or none.
    if (opensHere) shownForAddress = true;
    if (!called) return;
    named.current?.scrollIntoView({ block: 'start' });
    named.current?.focus();
  }, [opensHere, called]);

  // Once the list shows a tick or its "Undo", focus goes to the step put back, or to the row that
  // took the ticked one's place: the next, else the one before, else the heading.
  useLayoutEffect(() => {
    const now = follow.current;
    if (!now?.shows(listed)) return;
    follow.current = undefined;
    const boxes = [
      ...(list.current?.querySelectorAll<HTMLElement>('input[type="checkbox"]') ?? []),
    ];
    const box =
      now.at === undefined
        ? list.current?.querySelector<HTMLElement>(`[data-step="${now.id}"] input`)
        : (boxes[now.at] ?? boxes[now.at - 1]);
    (box ?? named.current)?.focus();
  });

  if (!opened && listed.length === 0) return null;
  const rows = all ? listed : listed.slice(0, DUE_SHOWN);

  /**
   * Ticks a step, kept at once: it stays in its row a moment, ticked, then leaves with a toast
   * whose "Undo" puts it back, focus going on where it was on its box. Unticked in its moment, it
   * stays.
   */
  const tick = (due: DueStep, at: number) => {
    const { step, application } = due;
    // The box keeps focus through its moment.
    follow.current = { id: step.id, shows: () => true };
    // Said once it's both kept and gone from the list.
    let left = false;
    let saved = false;
    const undo = async () => {
      release(step.id);
      follow.current = { id: step.id, shows: (now) => now.some((e) => e.step.id === step.id) };
      let back = false;
      try {
        back = await changes.replace(application.id, 'steps', step);
        if (!back) logger.error('Applications: a next step to untick from the list is gone');
      } catch (error) {
        logger.error('Applications: a next step ticked from the list couldn’t be unticked', error);
      }
      if (back) return;
      follow.current = undefined;
      showToast({ text: withCode(ERRORS.stepUnsaved), undo });
    };
    const say = () => {
      if (left && saved) showToast({ text: 'Next step done.', undo });
    };
    hold(step.id, due, () => {
      left = true;
      // Focus that's still on its box goes to the row in its place, as it leaves.
      const boxes = [
        ...(list.current?.querySelectorAll<HTMLElement>('input[type="checkbox"]') ?? []),
      ];
      const box = boxes.find(
        (each) => each.closest('[data-step]')?.getAttribute('data-step') === step.id,
      );
      if (box !== undefined && box === document.activeElement) {
        follow.current = { id: step.id, shows: () => true, at: boxes.indexOf(box) };
      }
      say();
    });
    void (async () => {
      let kept: unknown;
      try {
        kept = await changes.replace(application.id, 'steps', { ...step, doneAt: at });
      } catch (error) {
        logger.error('Applications: a next step couldn’t be ticked from the list', error);
      }
      if (kept !== true) {
        if (kept === false) logger.error('Applications: a next step ticked from the list is gone');
        follow.current = undefined;
        release(step.id);
        setFailed(ERRORS.stepUnsaved);
        return;
      }
      setFailed(undefined);
      saved = true;
      say();
    })();
  };

  /** Unticks a step in its moment: it stays where it is, unticked, while that's kept. */
  const untick = (due: DueStep) => {
    const { step, application } = due;
    const kept = keep(step.id, due);
    void (async () => {
      let back: unknown;
      try {
        back = await changes.replace(application.id, 'steps', step);
      } catch (error) {
        logger.error('Applications: a next step couldn’t be unticked from the list', error);
      }
      kept(back === true);
      if (back === true) return;
      if (back === false) logger.error('Applications: a next step unticked from the list is gone');
      setFailed(ERRORS.stepUnsaved);
    })();
  };

  return (
    <section data-glide className={board['section']} aria-labelledby={heading}>
      <h2 id={heading} ref={named} tabIndex={-1} className={board['title']}>
        Next steps
      </h2>
      {listed.length === 0 ? (
        <p data-glide className={styles['none']}>
          Nothing else is due.
        </p>
      ) : (
        <ul ref={list} className={styles['list']}>
          {rows.map((due) => (
            <DueRow
              key={due.step.id}
              due={due}
              now={now}
              held={held.get(due.step.id)?.ticked === true}
              onTick={(on, at) => {
                if (on) tick(due, at);
                else untick(due);
              }}
            />
          ))}
        </ul>
      )}
      {listed.length > DUE_SHOWN && (
        <span data-glide className={styles['more']}>
          <Button
            variant="link"
            onPress={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : `Show all ${String(listed.length)}`}
          </Button>
        </span>
      )}
      {failed !== undefined && <Failure error={failed} className={steps['problem']} {...shown} />}
    </section>
  );
}

/** A step due: its box, labelled by its words, and under them its day and its application. */
function DueRow({
  due: { step, application },
  now,
  held,
  onTick,
}: {
  due: DueStep;
  now: number;
  /** Ticked a moment ago, and still in its row: shown ticked. */
  held: boolean;
  /** Ticked or unticked, and when. */
  onTick: (on: boolean, at: number) => void;
}) {
  const dayId = useId();
  const day = dueOf(step, now);
  return (
    <li
      data-step={step.id}
      data-glide={step.id}
      className={`${styles['row'] ?? ''} ${held ? (steps['leaving'] ?? '') : ''}`}
      {...(held ? { style: LEAVING } : {})}
    >
      <Checkbox
        long
        isSelected={held}
        onChange={(on) => {
          onTick(on, Date.now());
        }}
        {...(day === undefined ? {} : { 'aria-describedby': dayId })}
      >
        <span className={held ? steps['ticked'] : steps['stepWords']}>{step.words}</span>
      </Checkbox>
      <p className={styles['about']}>
        {day !== undefined && <StepDay id={dayId} day={day} />}
        <span aria-hidden="true">{DOT}</span>
        <a className={styles['application']} href={hrefOf('applications', application.id)}>
          {applicationWords(application)}
        </a>
      </p>
    </li>
  );
}
