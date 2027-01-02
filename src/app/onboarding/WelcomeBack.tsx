import { useEffect, useMemo, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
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
  /** Whether an AI of theirs has to be connected again. */
  mustReconnect: boolean;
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

/** The wall's fields: what came back, their AI where it's signed out, then the board's jobs. */
function fieldsOf(
  { restored, mustReconnect }: Back,
  coming: JobsComing | undefined,
  onConnect: (() => void) | undefined,
): WallField[] {
  const isHere = coming?.status === 'here';
  const told = coming?.told;
  return [
    ...broughtBack(restored, coming !== undefined).map(({ label, count }) => ({
      ...{ id: label, label, value: figure(count), share: 1, wasHere: true },
    })),
    ...(mustReconnect
      ? [
          {
            ...{ id: 'ai', label: 'Your AI', value: 'signed out', share: 0, isLeft: true },
            press: onConnect && { label: 'connect your ai again', onPress: onConnect },
          },
        ]
      : []),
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
 * backup has no keys and no sign-ins in it, with the way to connect it again. Where the board's
 * off, it's that from the start.
 */
export function WelcomeBack({
  back,
  coming,
  onDashboard,
  onConnect,
  onAgain,
  late = LATE,
}: {
  back: Back;
  /** The job board's jobs: none where they have it off. */
  coming: JobsComing | undefined;
  onDashboard: () => void;
  /** Opens where their AIs are connected. */
  onConnect: () => void;
  /** Asks for the jobs again, once they couldn't be had. */
  onAgain: () => void;
  late?: number;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const { name, mustReconnect } = back;
  const isHere = coming?.status === 'here';
  const hasFailed = coming?.status === 'failed';
  const { all, share } = openJobsOf(coming?.told);
  const filled = useEased(isHere ? 1 : share);
  const isWaiting = coming !== undefined && !hasFailed && !(isHere && filled === 1);
  const isLate = useIsLate(isWaiting, late);
  useEnterToContinue(onDashboard, !isWaiting);
  const fields = useMemo(
    () => fieldsOf(back, coming, isWaiting ? undefined : onConnect),
    [back, coming, isWaiting, onConnect],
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
          <div className={`${styles['say'] ?? ''} ${moment['up'] ?? ''}`} {...at(1)}>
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
            {!isWaiting && (
              <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
                <Button variant="cta" onPress={onDashboard}>
                  open the dashboard
                </Button>
                {hasFailed && <Again onAgain={onAgain} />}
              </div>
            )}
            {!isWaiting && mustReconnect && (
              <span className={`${styles['note'] ?? ''} ${moment['up'] ?? ''}`} {...at(3)}>
                you’re signed out of your ai. backups never hold keys or sign-ins.{' '}
                <Button variant="link" onPress={onConnect}>
                  connect it again
                </Button>
              </span>
            )}
            {hasFailed && (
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
          {isHere && !isWaiting ? 'every open job is here.' : ''}
        </VisuallyHidden>
      </main>
    </div>
  );
}
