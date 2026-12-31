import { useEffect, useMemo, useRef, useState } from 'react';
import { countryName } from '../../bank/standing';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import type { BoardComing } from '../../job-board/coming';
import { OTHERS, SEVERAL } from '../../job-board/shelves';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';
import { Highlighter, Lockup } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import { FieldWall, type WallField } from './FieldWall';
import type { Restored } from './restore';
import rows from './so-far.module.css';
import { useEased } from './use-eased';
import { broughtBack } from './welcome-back-words';
import own from './welcome-back.module.css';
import styles from './welcome.module.css';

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
  return isLate;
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

/** How many jobs the board has, once that's known, and how much of them is here, 0 to 1. */
function countOf(told: BoardComing | undefined): { all: number | undefined; share: number } {
  if (told === undefined) return { all: undefined, share: 0 };
  const all = told.shelves.reduce((sum, { jobs }) => sum + jobs, 0);
  const here = told.shelves.reduce((sum, { jobs, share }) => sum + jobs * share, 0);
  return { all, share: all === 0 ? 0 : here / all };
}

/**
 * What the welcome turns into once a backup is restored (DESIGN 7, "Welcome back"): a form as wide
 * as the page, filled in as things come, what was in the backup first and then the job board's
 * jobs, a field for each country, with how many are here counting up as the headline. So the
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
  const { all, share } = countOf(coming?.told);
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
  /** The headline's: a count once there's one, and what goes on until then. */
  const [first, second] =
    filled === 0
      ? ['putting it', 'all back.']
      : [
          figure(Math.round((all ?? 0) * filled)),
          filled === 1 ? 'jobs, all here.' : 'jobs and counting.',
        ];
  return (
    <div className={styles['welcome']} data-surface="brand">
      <header className={styles['header']}>
        <Lockup />
        <span className={styles['tag']}>{`free${DOT}no account${DOT}your ai`}</span>
      </header>
      <main className={own['main']}>
        <div className={own['top']}>
          <h1
            ref={heading}
            tabIndex={-1}
            className={styles['hero']}
            aria-label={isWaiting ? 'putting it all back' : undefined}
          >
            {isWaiting ? (
              <>
                <span className={`${styles['line'] ?? ''} ${own['count'] ?? ''}`}>{first}</span>{' '}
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
          <div className={`${own['say'] ?? ''} ${moment['up'] ?? ''}`} {...at(1)}>
            <p key={now} className={`${styles['lead'] ?? ''} ${moment['in'] ?? ''}`}>
              {now === 'over' &&
                (hasFailed
                  ? `your backup is restored${whose}.`
                  : `it’s all here${whose}${isHere ? ', with every open job' : ''}. pick up where you left off.`)}
              {now === 'jobs' &&
                `your backup is restored${whose}. now ${all === undefined ? 'every open job' : `all ${figure(all)} open jobs`}, so they’re there as you go in. you only wait for them once.`}
              {now === 'fit' && 'last thing: putting the ones that fit you best first.'}
              {now === 'late' && 'this is taking a while. the rest can come while you look around.'}
            </p>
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
                {hasFailed && (
                  <Button variant="link" onPress={onAgain}>
                    try again
                  </Button>
                )}
              </div>
            )}
            {!isWaiting && mustReconnect && (
              <span
                className={`${styles['note'] ?? ''} ${own['note'] ?? ''} ${moment['up'] ?? ''}`}
                {...at(3)}
              >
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
        {isWaiting && (
          <div
            className={rows['heard']}
            role="progressbar"
            aria-label="open jobs"
            aria-valuenow={Math.round(filled * 100)}
          />
        )}
        <FieldWall label="what’s back" fields={fields} />
        <p role="status" className={rows['heard']}>
          {isHere && !isWaiting ? 'every open job is here.' : ''}
        </p>
      </main>
    </div>
  );
}
