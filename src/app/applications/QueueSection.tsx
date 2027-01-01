import { useContext, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, Failure, ShownAt } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { logger } from '../../lib/logger';
import { unstarted, type QueueItem } from '../../queue/item';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import ways from '../../ui/components/row-ways.module.css';
import { Waiting } from '../../ui/components/Waiting';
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
  /** Each fails where the queue couldn't be turned on, or off. */
  onStart: () => Promise<void>;
  onStop: () => Promise<void>;
}

/** What the switch says where a press of it didn't take. */
const UNSWITCHED = { start: ERRORS.queueUnstarted, stop: ERRORS.queueUnstopped } as const;

/**
 * The switch's presses: which one is on its way, and which didn't take. It's said whichever button
 * is there by then, as the queue may have stopped by itself meanwhile. "Stop" can be pressed while
 * the start is still on its way, and what comes of the start then says nothing.
 */
function useSwitch({ onStart, onStop }: QueueSwitch) {
  const [going, setGoing] = useState<keyof typeof UNSWITCHED>();
  const [failed, setFailed] = useState<keyof typeof UNSWITCHED>();
  const last = useRef<keyof typeof UNSWITCHED>(undefined);
  const press = (way: keyof typeof UNSWITCHED) => {
    last.current = way;
    setFailed(undefined);
    setGoing(way);
    void (way === 'start' ? onStart : onStop)()
      .catch((error: unknown) => {
        logger.error(`Applications: the queue didn’t ${way}`, error);
        if (last.current === way) setFailed(way);
      })
      .finally(() => {
        if (last.current === way) setGoing(undefined);
      });
  };
  return { going, failed, press };
}

/** The queue, where it can't be read, in the place it has over the board. */
export function QueueUnread() {
  const heading = useId();
  const shown = useContext(ShownAt);
  return (
    <section data-glide className={styles['queue']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['queueTitle']}>
        Applying for you
      </h2>
      <Trouble error={ERRORS.queueUnread} {...shown} />
    </section>
  );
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
  /** What's left of today's free allowance, once it's read, or that it can't be. */
  allowance?: AllowanceToday | 'unread' | undefined;
  /** The section, for focus to find its rows' ways by (`useTakingOut`). */
  section: RefObject<HTMLElement | null>;
  /** Takes one out of the queue, before it's started on. */
  onTakeOut: (item: QueueItem) => void;
}) {
  const heading = useId();
  const shown = useContext(ShownAt);
  // Whether what's up next is still being read for what it asks (`BeforeStart`).
  const [checking, setChecking] = useState(false);
  const { going, failed, press } = useSwitch(control);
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
  const left = typeof allowance === 'object' ? allowanceWords(allowance, counts.next) : undefined;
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
          <Button
            variant="stop"
            isPending={going === 'stop'}
            working="Stopping"
            onPress={() => {
              press('stop');
            }}
          >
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
              {/* Each application's page is opened from the web, wherever their AI runs. */}
              <NeedsInternet>
                <Button
                  variant="primary"
                  isPending={going === 'start'}
                  working="Starting"
                  onPress={() => {
                    press('start');
                  }}
                >
                  Start applying
                </Button>
              </NeedsInternet>
              {/* Beside the button, so it stays put as the reading ends with nothing to ask. */}
              {checking && <Waiting>Checking what these applications ask</Waiting>}
              {left !== undefined && <p className={styles['allowance']}>{left}</p>}
              {/* It's only for knowing: the queue starts all the same. */}
              {allowance === 'unread' && (
                <Failure
                  error={ERRORS.allowanceUnread}
                  className={styles['allowance']}
                  role="status"
                  {...shown}
                />
              )}
            </div>
          </>
        )
      )}
      {failed !== undefined && (
        <Failure error={UNSWITCHED[failed]} className={styles['problem']} {...shown} />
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
