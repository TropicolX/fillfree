import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ERRORS, withCode, type ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { showToast } from '../../ui/components/Toast';
import { hrefOf } from '../router';
import type { ApplicationChanges } from './application-changes';
import type { Card } from './board';
import { applicationWords, DUE_SHOWN, dueAcross, type DueStep } from './due-steps';
import { dueOf } from './next-steps';
import steps from './application.module.css';
import board from './board.module.css';
import styles from './due-steps.module.css';

/*
 * "Next steps" on the Applications page (SPEC 4.11; DESIGN 7, "Next steps, reminders and a
 * weekly goal"): every step not done that has a day, across applications, the soonest first, each
 * ticked here as on its application's page, with its day and the application it's for, a link to
 * its page. Five show, the rest behind "Show all next steps". Not there with none due as the page
 * opens.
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
  const [all, setAll] = useState(false);
  const [failed, setFailed] = useState<ErrorEntry>();
  const follow = useRef<Follow>(undefined);
  const shown = useContext(ShownAt);
  const listed = dueAcross(cards);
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

  const tick = ({ step, application }: DueStep, at: number) => {
    const row = listed.findIndex((each) => each.step.id === step.id);
    follow.current = {
      id: step.id,
      shows: (now) => !now.some((each) => each.step.id === step.id),
      at: row,
    };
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
        setFailed(ERRORS.stepUnsaved);
        return;
      }
      setFailed(undefined);
      const undo = async () => {
        follow.current = { id: step.id, shows: (now) => now.some((e) => e.step.id === step.id) };
        let back = false;
        try {
          back = await changes.replace(application.id, 'steps', step);
          if (!back) logger.error('Applications: a next step to untick from the list is gone');
        } catch (error) {
          logger.error(
            'Applications: a next step ticked from the list couldn’t be unticked',
            error,
          );
        }
        if (back) return;
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.stepUnsaved), undo });
      };
      showToast({ text: 'Next step done.', undo });
    })();
  };

  return (
    <section className={board['section']} aria-labelledby={heading}>
      <h2 id={heading} ref={named} tabIndex={-1} className={board['title']}>
        Next steps
      </h2>
      {listed.length === 0 ? (
        <p className={styles['none']}>Nothing else is due.</p>
      ) : (
        <ul ref={list} className={styles['list']}>
          {rows.map((due) => (
            <DueRow
              key={due.step.id}
              due={due}
              now={now}
              onTick={(at) => {
                tick(due, at);
              }}
            />
          ))}
        </ul>
      )}
      {listed.length > DUE_SHOWN && (
        <span className={styles['more']}>
          <Button
            variant="link"
            onPress={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : `Show all next steps (${String(listed.length)})`}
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
  onTick,
}: {
  due: DueStep;
  now: number;
  onTick: (at: number) => void;
}) {
  const dayId = useId();
  const day = dueOf(step, now);
  return (
    <li data-step={step.id} className={styles['row']}>
      <Checkbox
        long
        isSelected={false}
        onChange={(on) => {
          if (on) onTick(Date.now());
        }}
        {...(day === undefined ? {} : { 'aria-describedby': dayId })}
      >
        <span className={steps['stepWords']}>{step.words}</span>
      </Checkbox>
      <p className={styles['about']}>
        {day !== undefined && (
          <span id={dayId} className={day.overdue ? steps['overdue'] : undefined}>
            {day.words}
          </span>
        )}
        <span aria-hidden="true"> · </span>
        <a className={styles['application']} href={hrefOf('applications', application.id)}>
          {applicationWords(application)}
        </a>
      </p>
    </li>
  );
}
