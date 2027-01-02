import { useEffect, useMemo, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import { PROVIDERS, type ProviderKind } from '../../ai/providers';
import { countryName } from '../../bank/standing';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { type BoardComing, openJobsOf } from '../../job-board/coming';
import { OTHERS, SEVERAL } from '../../job-board/shelves';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';
import { Highlighter, Lockup } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { useHandsOn } from '../../ui/components/hand-on';
import { Known } from '../../ui/components/Known';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Ended, Followed } from '../ai-sign-in/Followed';
import { OWN_BUTTON } from '../ai-sign-in/own-button';
import { openRouterWayIn } from '../ai-sign-in/openrouter';
import { useHandOver } from '../ai-sign-in/use-hand-over';
import { type Standing, useWayIn } from '../ai-sign-in/use-way-in';
import { wayBackTo } from '../ai-sign-in/way-back';
import type { WayIn } from '../ai-sign-in/way-in';
import { useEnterToContinue } from './enter';
import { FieldWall, type WallField } from './FieldWall';
import type { Restored } from './restore';
import { useEased } from '../use-eased';
import { broughtBack } from './welcome-back-words';
import styles from './welcome-back.module.css';

/** Someone's things as a restore left them: whose, and how many of each. */
export interface Back {
  /** Their first name as they wrote it, or nothing. */
  name: string;
  restored: Restored;
  /** The AI of theirs that has to be connected again, as its key or sign-in isn't here. */
  signedOut?: Connection | undefined;
}

/** The job board's jobs, as they come. */
export interface JobsComing {
  /** On their way, all here with the Jobs page's list of them made, or not to be had now. */
  status: 'coming' | 'here' | 'failed';
  /** How far they are, once that's known. */
  told: BoardComing | undefined;
}

/** How long they're waited for before there's a way in without them, in milliseconds. */
const LATE = 60_000;
/** The most that's drawn as here while something is still to come. */
const NEARLY = 0.95;

/** Whether the wait has gone on for `late`, for as long as there is one. */
function useIsLate(isWaiting: boolean, late: number): boolean {
  const [isLate, setIsLate] = useState(false);
  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = setTimeout(() => {
      setIsLate(true);
    }, late);
    return () => {
      clearTimeout(timer);
      setIsLate(false);
    };
  }, [isWaiting, late]);
  // Never a moment past the wait itself: the timer's answer is cleared a frame after it ends.
  return isLate && isWaiting;
}

/** What a shelf of the board is called on its field: a country, but for the two that aren't one. */
const shelfName = (shelf: string) =>
  shelf === SEVERAL
    ? 'Several countries'
    : shelf === OTHERS
      ? 'Everywhere else'
      : countryName(shelf).replace(/^the /, '');

/** The signed-out AI's field: empty till it's being signed in to, then filled a step at a time. */
function aiField(
  kind: ProviderKind,
  now: Standing | undefined,
  isBack: boolean,
  onConnect: (() => void) | undefined,
): WallField {
  const ai = { id: 'ai', label: 'Your AI' };
  const { name } = PROVIDERS[kind];
  if (isBack) return { ...ai, value: name, share: 1 };
  if (now?.is === 'going') return { ...ai, value: name, share: now.at / now.way.steps.length };
  return {
    ...{ ...ai, value: 'signed out', share: 0, isLeft: true },
    press: onConnect && { label: 'connect your ai again', onPress: onConnect },
  };
}

/** The wall's fields: what came back, their AI where it's signed out, then the board's jobs. */
function fieldsOf(
  { restored }: Back,
  coming: JobsComing | undefined,
  ai: WallField | undefined,
): WallField[] {
  const isHere = coming?.status === 'here';
  const told = coming?.told;
  return [
    ...broughtBack(restored, coming !== undefined).map(({ label, count }) => ({
      ...{ id: label, label, value: figure(count), share: 1, wasHere: true },
    })),
    ...(ai === undefined ? [] : [ai]),
    ...(told === undefined
      ? []
      : [
          {
            ...{ id: 'fit', label: 'Best fit', value: 'sorted' },
            share: isHere ? 1 : NEARLY * told.fit,
          },
          ...told.shelves
            .filter(({ jobs }) => jobs > 0)
            .sort((one, other) => other.jobs - one.jobs)
            .map(({ shelf, jobs, share }) => ({
              ...{ id: shelf, label: shelfName(shelf), value: figure(jobs) },
              share: isHere ? 1 : share,
            })),
        ]),
  ];
}

/** What's said once their AI is back. */
const backAgain = (kind: ProviderKind) => `${PROVIDERS[kind].name.toLowerCase()} is connected.`;

/** Asks for the jobs again: gone once it has, so the headline takes the keyboard from it. */
function Again({ onAgain }: { onAgain: () => void }) {
  const part = useRef<HTMLSpanElement>(null);
  useHandsOn(part);
  return (
    <span ref={part}>
      <Button variant="link" onPress={onAgain}>
        try again
      </Button>
    </span>
  );
}

/**
 * What the welcome turns into once a backup is restored (DESIGN 7, "Welcome back"): a form as wide
 * as the page, filled in as things come, what was in the backup first and then the job board's
 * jobs, a field for each country, with how many are here counting up as the headline and one field
 * for all of them under the words, where the way on comes. So the
 * dashboard has all of them as it opens. Once they're here it's "you're set" for someone who has
 * been here: their name and the way on. An AI of theirs is the one field that stays empty, as a
 * backup has no keys and no sign-ins in it. One that's signed in to is signed in to again from here,
 * followed beside the headline as its field fills ("An AI connected, followed"); for a key it opens
 * where it's pasted. Where the board's off, it's that from the start.
 */
export function WelcomeBack({
  back,
  coming,
  onDashboard,
  connections,
  onConnected,
  onConnect,
  onAgain,
  wayBack = wayBackTo,
  freeWay = openRouterWayIn,
  late = LATE,
}: {
  back: Back;
  /** The job board's jobs: none where they have it off. */
  coming: JobsComing | undefined;
  onDashboard: () => void;
  connections: Pick<Connections, 'list' | 'save'>;
  /** An AI was connected from here. */
  onConnected: (made: Made) => void;
  /** Opens where their AIs are connected. */
  onConnect: () => void;
  /** Asks for the jobs again, once they couldn't be had. */
  onAgain: () => void;
  /** The way back to a signed-out AI, where it's signed in to. */
  wayBack?: (connection: Connection) => WayIn | undefined;
  /** The free models, for an account with no plan. */
  freeWay?: () => WayIn;
  late?: number;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const { name, signedOut } = back;
  const isHere = coming?.status === 'here';
  const hasFailed = coming?.status === 'failed';
  const { all, share } = openJobsOf(coming?.told);
  const filled = useEased(isHere ? 1 : share);
  const isWaiting = coming !== undefined && !hasFailed && !(isHere && filled === 1);
  const isLate = useIsLate(isWaiting, late);
  // Kept for as long as it's the way back: it knows who has signed in by it.
  const [way, setWay] = useState(() => signedOut && wayBack(signedOut));
  /** Which AI it's about: theirs, or the free models once an account turned out to have no plan. */
  const [kind, setKind] = useState(signedOut?.kind);
  const Own = kind && OWN_BUTTON[kind];
  const [said, setSaid] = useState('');
  const ai = useWayIn({
    ...{ connections, say: setSaid },
    onConnected: (made) => {
      if (made.waits === undefined) setSaid(backAgain(made.connection.kind));
      onConnected(made);
    },
  });
  const words = useRef<HTMLDivElement>(null);
  useHandOver(ai.now, words, heading);
  const { start } = ai;
  const isFollowed = ai.now !== undefined;
  const isOver = !isWaiting && !isFollowed;
  useEnterToContinue(onDashboard, isOver);
  const connect = () => {
    if (way === undefined) onConnect();
    else start(way);
  };
  // None while the jobs come, as then it's drawn again for every frame of the count.
  const press = isWaiting ? undefined : connect;
  const fields = useMemo(
    () => fieldsOf(back, coming, kind && aiField(kind, ai.now, ai.isBack, press)),
    [back, coming, press, kind, ai.now, ai.isBack],
  );
  const whose = name === '' ? '' : `, ${name}`;
  /** The words of now, each fading in over the last. */
  const now = !isWaiting ? 'over' : isLate ? 'late' : filled === 1 ? 'fit' : 'jobs';
  /** How many are here, of how many, once that's known. */
  const count = all === undefined ? undefined : figure(Math.round(all * filled));
  /** The headline's: a count once there's one, and what goes on until then. */
  const [first, second] =
    filled === 0
      ? ['putting it', 'all back.']
      : [count ?? figure(0), filled === 1 ? 'jobs, all here.' : 'jobs and counting.'];
  return (
    <div className={styles['welcome']} data-surface="brand">
      <header className={styles['header']}>
        <Lockup />
        <span className={styles['tag']}>{`free${DOT}no account${DOT}your ai`}</span>
      </header>
      <main className={styles['main']}>
        <div className={styles['top']}>
          <h1
            ref={heading}
            tabIndex={-1}
            className={styles['hero']}
            aria-label={isWaiting ? 'putting it all back' : undefined}
          >
            {isWaiting ? (
              <>
                <span className={`${styles['line'] ?? ''} ${styles['count'] ?? ''}`}>{first}</span>{' '}
                <span key={second} className={`${styles['line'] ?? ''} ${moment['up'] ?? ''}`}>
                  {second}
                </span>
              </>
            ) : (
              <>
                <span className={`${styles['line'] ?? ''} ${moment['up'] ?? ''}`}>welcome</span>{' '}
                <span className={styles['line']}>
                  <Highlighter sweepAt={1}>back.</Highlighter>
                </span>
              </>
            )}
          </h1>
          <div ref={words} className={`${styles['say'] ?? ''} ${moment['up'] ?? ''}`} {...at(1)}>
            {ai.now?.is === 'going' && <Followed now={ai.now} size="brand" onStop={ai.stop} />}
            {ai.now?.is === 'ended' && (
              <Ended
                now={ai.now}
                size="brand"
                step="onboarding"
                on={{
                  again: connect,
                  account: connect,
                  free: () => {
                    const instead = freeWay();
                    setKind('openrouter');
                    setWay(instead);
                    start(instead);
                  },
                  'go-on': onDashboard,
                }}
                // Another way is in the dashboard's settings. Kept, its "Continue" opens it.
                {...(!ai.now.isKept && {
                  wayOut: { words: 'Open the dashboard', onPress: onDashboard },
                })}
              />
            )}
            {!isFollowed && (
              <p key={now} className={`${styles['lead'] ?? ''} ${moment['in'] ?? ''}`}>
                {now === 'over' &&
                  (hasFailed
                    ? `your backup is restored${whose}.`
                    : `it’s all here${whose}${isHere ? ', with every open job' : ''}. pick up where you left off.`)}
                {now === 'jobs' &&
                  `your backup is restored${whose}. now ${all === undefined ? 'every open job' : `all ${figure(all)} open jobs`}, so they’re there as you go in. you only wait for them once.`}
                {now === 'fit' && 'last thing: putting the ones that fit you best first.'}
                {now === 'late' &&
                  (count === undefined || all === undefined
                    ? 'this is taking a while. the jobs can come while you look around.'
                    : `this is taking a while. ${count} of ${figure(all)} jobs are here, and the rest can come while you look around.`)}
              </p>
            )}
            {isWaiting && (
              <div className={styles['known']}>
                <Known
                  done={filled}
                  label="open jobs"
                  saying={
                    count === undefined || all === undefined
                      ? undefined
                      : `${count} of ${figure(all)}`
                  }
                />
              </div>
            )}
            {isLate && (
              <Button variant="link" onPress={onDashboard}>
                go in now
              </Button>
            )}
            {isOver && (
              <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
                <Button variant="cta" onPress={onDashboard}>
                  open the dashboard
                </Button>
                {hasFailed && <Again onAgain={onAgain} />}
              </div>
            )}
            {isOver && kind !== undefined && (
              <div className={`${styles['note'] ?? ''} ${moment['up'] ?? ''}`} {...at(3)}>
                {ai.isBack ? (
                  backAgain(kind)
                ) : (
                  <>
                    you’re signed out of your ai. backups never hold keys or sign-ins.{' '}
                    {Own !== undefined ? (
                      <div>
                        <Own onPress={connect} />
                      </div>
                    ) : (
                      <Button variant="link" onPress={connect}>
                        connect it again
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
            {hasFailed && !isFollowed && (
              <Failure
                error={{
                  ...ERRORS.boardUnreached,
                  words: ERRORS.boardUnreached.words.toLowerCase(),
                }}
                step="onboarding"
                className={styles['problem']}
                lowercase
              />
            )}
          </div>
        </div>
        <FieldWall label="what’s back" fields={fields} />
        <VisuallyHidden role="status">
          {said !== '' ? said : isHere && !isWaiting ? 'every open job is here.' : ''}
        </VisuallyHidden>
      </main>
    </div>
  );
}
