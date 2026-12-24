import { useContext, useId, useMemo, useState, type RefObject } from 'react';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { unstarted, type QueueItem } from '../../queue/item';
import { Button } from '../../ui/components/Button';
import { useLongWait } from '../../ui/components/long-wait';
import ways from '../../ui/components/row-ways.module.css';
import styles from './applications.module.css';
import { allowanceWords, type AllowanceToday } from './allowance-words';
import { BeforeStart, type StartAsking } from './BeforeStart';
import type { QueueActions } from './queue-actions';
import { QueueWays } from './QueueWays';
import { ReadyAnswers } from './ReadyAnswers';
import type { Lined } from './queue-view';
import { GROUP_TITLES, GROUPS, queueWords, type Group } from './queue-words';
import { figure } from '../../lib/written-in';

/*
 * The agent's queue on the Applications page (SPEC 4.9): what needs the person
 * first, then what's ready for them to submit, what's under way, what's next, and what's done,
 * each application with where it stands in a sentence. One not started on yet can be taken out
 * (DESIGN 7, "A job comes out of the queue"), its row fading as the ones under it close up.
 */

/** The section's one line: where fillfree works, so the person knows they can carry on. */
const summary = (counts: Readonly<Record<Group, number>>) =>
  counts.done === Object.values(counts).reduce((all, each) => all + each, 0)
    ? 'Everything in your queue is done.'
    : 'fillfree applies to these in a window of its own, so you can carry on.';

/** Whether the queue is on, and the person's ways to start and stop it. */
export interface QueueSwitch {
  on: boolean;
  /** Whether the computer is kept awake while it runs; unknown until asked. */
  awake: boolean | undefined;
  onStart: () => void;
  onStop: () => void;
}

/** The groups whose applications are the person's to go on with. */
const THEIRS = new Set<Group>(['needs-you', 'ready']);

export function QueueSection({
  lined,
  now,
  control,
  actions,
  asking,
  allowance,
  section,
  onTakeOut,
}: {
  lined: readonly Lined[];
  now: number;
  control: QueueSwitch;
  actions: QueueActions;
  /** What the queue asks before it starts. */
  asking: StartAsking;
  /** What's left of today's free allowance, once it's read. */
  allowance?: AllowanceToday | undefined;
  /** The section, for focus to find its rows' ways by (`useTakingOut`). */
  section: RefObject<HTMLElement | null>;
  /** Takes one out of the queue, before it's started on. */
  onTakeOut: (item: QueueItem) => void;
}) {
  const heading = useId();
  const shown = useContext(ShownAt);
  // Whether what's up next is still being read for what it asks (`BeforeStart`).
  const [checking, setChecking] = useState(false);
  const long = useLongWait(checking);
  const waiting = useMemo(
    () => lined.flatMap(({ item }) => (item.state === 'waiting' ? [item] : [])),
    [lined],
  );
  const companies = useMemo(
    () =>
      new Map(
        lined.flatMap(({ item, company }) => (company === undefined ? [] : [[item.id, company]])),
      ),
    [lined],
  );
  const worded = lined.map((each) => ({ ...each, ...queueWords(each.item, now) }));
  const counts = Object.fromEntries(
    GROUPS.map((group) => [group, worded.filter((each) => each.group === group).length]),
  ) as Record<Group, number>;
  // How far today's free allowance goes for what's up next (SPEC 4.9's "Show what's left").
  const left = allowance === undefined ? undefined : allowanceWords(allowance, counts.next);
  return (
    <section
      ref={section}
      data-glide
      data-fades-out
      className={styles['queue']}
      aria-labelledby={heading}
      aria-busy={checking}
    >
      <h2 id={heading} tabIndex={-1} className={styles['queueTitle']}>
        Applying for you
      </h2>
      <p className={styles['summary']}>{summary(counts)}</p>
      {control.on ? (
        <div data-glide data-fades-out className={styles['switch']}>
          <Button variant="stop" onPress={control.onStop}>
            Stop
          </Button>
          {control.awake === false && (
            <p className={styles['awake']}>
              Keep your computer from going to sleep until fillfree is done.
            </p>
          )}
        </div>
      ) : (
        counts.next > 0 && (
          <>
            <BeforeStart
              waiting={waiting}
              companies={companies}
              asking={asking}
              onChecking={setChecking}
            />
            <div data-glide data-fades-out className={styles['switch']}>
              <Button variant="primary" onPress={control.onStart}>
                Start applying
              </Button>
              {/* Beside the button, so it stays put as the reading ends with nothing to ask. */}
              {long && (
                <p className={styles['checking']} role="status">
                  Checking what these applications ask…
                </p>
              )}
              {left !== undefined && <p className={styles['allowance']}>{left}</p>}
            </div>
          </>
        )
      )}
      {GROUPS.filter((group) => counts[group] > 0).map((group) => (
        <section
          key={group}
          data-glide
          data-fades-out
          className={styles['group']}
          aria-labelledby={`${heading}-${group}`}
        >
          <h3 id={`${heading}-${group}`} className={styles['groupTitle']}>
            {GROUP_TITLES[group]}
            <span className={group === 'needs-you' ? styles['needsYou'] : styles['count']}>
              {figure(counts[group])}
            </span>
          </h3>
          <ol className={styles['list']}>
            {worded
              .filter((each) => each.group === group)
              .map(({ item, company, answers, documents, words }) => (
                <li
                  key={item.id}
                  data-glide
                  data-fades-out
                  className={`${styles['row'] ?? ''} ${ways['row'] ?? ''}`}
                >
                  <div className={styles['rowTop']}>
                    <p className={styles['title']}>{item.title}</p>
                    {unstarted(item) && (
                      <span
                        className={`${styles['takeOut'] ?? ''} ${ways['later'] ?? ''}`}
                        data-take-out={item.id}
                      >
                        <Button
                          variant="link"
                          // Its words first, so a press by voice of what's shown finds it.
                          aria-label={`Remove from queue: ${item.title}`}
                          onPress={() => {
                            onTakeOut(item);
                          }}
                        >
                          Remove from queue
                        </Button>
                      </span>
                    )}
                  </div>
                  {company !== undefined && <p className={styles['meta']}>{company}</p>}
                  {words !== undefined && <p className={styles['words']}>{words}</p>}
                  {item.code !== undefined && <ErrorCode error={{ code: item.code }} {...shown} />}
                  {group === 'ready' && answers !== undefined && (
                    <ReadyAnswers answers={answers} documents={documents} />
                  )}
                  {/* Fresh with each change to the row, so a way pressed is offered again where
                      it pauses again, as the page may not have seen it move. */}
                  {THEIRS.has(group) && (
                    <QueueWays key={item.updatedAt} item={item} actions={actions} />
                  )}
                </li>
              ))}
          </ol>
        </section>
      ))}
    </section>
  );
}
