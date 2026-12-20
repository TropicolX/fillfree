import {
  type Ref,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { Stage } from '../../tracker/record';
import { ButtonLink } from '../../ui/components/Button';
import { Skeleton } from '../../ui/components/Skeleton';
import { ErrorState } from '../../ui/components/States';
import { showToast } from '../../ui/components/Toast';
import type { Live } from '../live';
import { Back } from '../Back';
import { useThingTitle } from '../PageHead';
import { hrefOf, useQuery } from '../router';
import type { ApplicationChanges } from './application-changes';
import { ApplicationParts } from './ApplicationParts';
import type { CardChanges } from './Interviews';
import type { Opened, Reading } from './application-view';
import { cardOf } from './board';
import { moveCard, type Moving } from './board-moves';
import { MoveMenu } from './MoveMenu';
import { StageTrack, StageTrackHeld } from './StageTrack';
import { goesFurther } from './stage-track';
import type { PostingPeople, SiteLook } from './people-reads';
import type { WritingToThem } from './writing-to-them';
import type { Site } from '../../research/site';
import styles from './application.module.css';
import { DOT } from '../../lib/text';

/*
 * An application's own page (SPEC 4.11), opened from its card's title at its own address
 * ("#/applications/<id>") in place of the Applications page: the job it's for, where it stands
 * with "Move", and the way to the job; then their notes, what it told them, and what happened to
 * it.
 */

/** No interviews, where the page isn't given a way to read them: the same list each read. */
const NONE: readonly KeptInterview[] = [];
const NO_INTERVIEWS: Live<readonly KeptInterview[]> = {
  subscribe: () => () => undefined,
  value: () => NONE,
};

export function ApplicationDetail({
  id,
  application,
  interviews,
  interviewChanges,
  heading,
  now,
  moving,
  changes,
  people,
  look,
  writing,
}: {
  id: string;
  /** Each application, kept read by its id (`applicationView`). */
  application: (id: string) => Live<Reading>;
  /** Each application's interviews, kept read by its id (`interviewsView`). */
  interviews?: ((id: string) => Live<readonly KeptInterview[]>) | undefined;
  /** What changes an interview's card ("Get ready", "How did it go?"). */
  interviewChanges?: CardChanges | undefined;
  /** Its title, which takes focus as it opens from the board. */
  heading: Ref<HTMLHeadingElement>;
  now: number;
  /** Moving it, and putting it back with "Undo", as its card's "Move" does. */
  moving: Moving;
  /** What's changed on it here, each part kept on its own. */
  changes: ApplicationChanges;
  /** Who its posting names to reach, and the company's site (`postingPeople`). */
  people?: ((opened: Opened) => Promise<PostingPeople>) | undefined;
  /** Looks for people on the company's site, at the person's press (`lookingOnSites`). */
  look?: ((site: Site) => Promise<SiteLook>) | undefined;
  /** Writing to someone on it, from their row (`writingToThem`). */
  writing?: WritingToThem | undefined;
}) {
  const view = useMemo(() => application(id), [application, id]);
  const reading = useSyncExternalStore(view.subscribe, view.value);
  // The stage the page's last move took it on to, for the track to fill (DESIGN, "The stage track").
  const [reached, setReached] = useState<Stage>();
  const interviewing = useMemo(() => interviews?.(id) ?? NO_INTERVIEWS, [interviews, id]);
  const interviewsKept = useSyncExternalStore(interviewing.subscribe, interviewing.value);
  const found = useFound(people, reading);
  const shown = useContext(ShownAt);
  const named = useId();
  const titled = useThingTitle(heading);
  // Opened at a part, from a card's "What you told them" on the Interviews page.
  const asked = new URLSearchParams(useQuery()).get('focus');
  return (
    // Named by its heading, which the error state has none of.
    <article
      className={styles['detail']}
      aria-labelledby={reading === 'unread' ? undefined : named}
    >
      <Back to={hrefOf('applications')}>Back to your applications</Back>
      {reading === 'unread' ? (
        <ErrorState
          title={ERRORS.applicationUnread.words}
          code={<ErrorCode error={ERRORS.applicationUnread} {...shown} />}
        >
          Reload the page to try again.
        </ErrorState>
      ) : (
        <>
          {/* One heading while it's read and once it is, so focus given it as the page opens
              stays. */}
          <header className={styles['head']}>
            <h2 id={named} ref={titled} tabIndex={-1} className={styles['title']}>
              {reading === undefined ? (
                <>
                  <VisuallyHidden>Loading the application</VisuallyHidden>
                  <Skeleton type="title" width="medium" />
                </>
              ) : reading === 'gone' ? (
                'That application isn’t here'
              ) : (
                cardOf(reading.record, reading.job).title
              )}
            </h2>
            {reading === undefined ? (
              // The head's shape, line for line: who it's for, where it stands, and its ways.
              <div className={styles['loading']} aria-hidden="true">
                <Skeleton type="body" width="long" />
                <StageTrackHeld />
                <div className={styles['ways']}>
                  <span className={styles['wayLoading']} />
                </div>
              </div>
            ) : reading === 'gone' ? (
              <p className={styles['none']}>It may have been deleted.</p>
            ) : (
              <Head
                opened={reading}
                now={now}
                reached={reached}
                onMove={(to) => {
                  // Set by a move alone, so Undo changes the track with nothing drawn.
                  setReached(goesFurther(reading.record.stage, to) ? to : undefined);
                  void moveCard(moving, id, to, { say: showToast, settled: () => undefined });
                }}
              />
            )}
          </header>
          {reading !== 'gone' && (
            <ApplicationParts
              record={reading?.record}
              now={now}
              changes={changes}
              interviews={interviewsKept}
              interviewChanges={interviewChanges}
              opened={asked === 'told' ? 'told' : undefined}
              found={found}
              look={look}
              writing={writing}
            />
          )}
        </>
      )}
    </article>
  );
}

/**
 * Who an application's posting names to reach, and the company's site, read as it's read: each
 * posting is read once a visit (`postingPeople`), so reading it again as the application changes
 * asks nothing new.
 */
function useFound(
  people: ((opened: Opened) => Promise<PostingPeople>) | undefined,
  reading: Reading,
): PostingPeople | undefined {
  const [found, setFound] = useState<PostingPeople>();
  const opened = typeof reading === 'object' ? reading : undefined;
  useEffect(() => {
    if (people === undefined || opened === undefined) return;
    let gone = false;
    people(opened).then(
      (list) => {
        if (!gone) setFound(list);
      },
      (error: unknown) => {
        logger.warn('Applications: who a posting names couldn’t be read', error);
      },
    );
    return () => {
      gone = true;
    };
  }, [people, opened]);
  return found;
}

/**
 * Who it's for and where it stands, then its ways: "Move" and the way to the job, as a job
 * detail's head is.
 */
function Head({
  opened: { record, job },
  now,
  reached,
  onMove,
}: {
  opened: Opened;
  now: number;
  /** The stage the page's last move took it on to, further along the way. */
  reached: Stage | undefined;
  onMove: (to: Stage) => void;
}) {
  const card = cardOf(record, job);
  const about = [card.company, job?.place.trim()].filter(Boolean).join(DOT);
  return (
    <>
      {about !== '' && <p className={styles['about']}>{about}</p>}
      <StageTrack record={record} now={now} reached={reached} />
      <div className={styles['ways']}>
        <MoveMenu
          id={card.id}
          title={card.title}
          stage={card.stage}
          look="pill"
          onMove={(_id, to) => {
            onMove(to);
          }}
        />
        {job !== undefined ? (
          <ButtonLink variant="link" href={hrefOf('jobs', job.id)}>
            See the job
          </ButtonLink>
        ) : (
          record.address !== undefined && (
            <ButtonLink variant="link" href={record.address} target="_blank" rel="noreferrer">
              Open its page
            </ButtonLink>
          )
        )}
      </div>
    </>
  );
}
