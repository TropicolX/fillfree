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
import type { ApplicationRecord, Stage } from '../../tracker/record';
import { ButtonLink } from '../../ui/components/Button';
import { Skeleton } from '../../ui/components/Skeleton';
import { ErrorState } from '../../ui/components/States';
import { showToast } from '../../ui/components/Toast';
import type { Live } from '../live';
import { Back } from '../Back';
import { HeadWays, PageBody, useThingTitle } from '../PageHead';
import { ThingHead, ThingPage, WayHeld } from '../ThingHead';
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
 * ("#/applications/<id>") in place of the Applications page: its head on the brand ground, with
 * the job it's for, where it stands, "Move" and the way to the job; then on the body under it
 * their notes, what it told them, and what happened to it.
 */

/** No interviews, where the page isn't given a way to read them: the same list each read. */
const NONE: readonly KeptInterview[] = [];
const NO_INTERVIEWS: Live<readonly KeptInterview[] | undefined> = {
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
  onDelete,
}: {
  id: string;
  /** Each application, kept read by its id (`applicationView`). */
  application: (id: string) => Live<Reading>;
  /** Each application's interviews, kept read by its id (`interviewsView`). */
  interviews?: ((id: string) => Live<readonly KeptInterview[] | undefined>) | undefined;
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
  /** Deletes it and goes back to the board, saying whether it did. */
  onDelete?: ((record: ApplicationRecord) => Promise<boolean>) | undefined;
}) {
  const view = useMemo(() => application(id), [application, id]);
  const read = useSyncExternalStore(view.subscribe, view.value);
  // The application being deleted, shown as it was until the page is back on the board: the live
  // read leaves it out as soon as the delete is kept, so it would show as gone in between.
  const [leaving, setLeaving] = useState<Opened>();
  const reading = leaving ?? read;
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
  // Where it couldn't be read, the plain card a list keeps when its page can't be read: the way
  // back, and why, with no head to say anything in.
  if (reading === 'unread') {
    return (
      <PageBody one="Applications">
        <article className={styles['detail']}>
          <Back to={hrefOf('applications')}>Back to your applications</Back>
          <ErrorState
            title={ERRORS.applicationUnread.words}
            code={<ErrorCode error={ERRORS.applicationUnread} {...shown} />}
          >
            Reload the page to try again.
          </ErrorState>
        </article>
      </PageBody>
    );
  }
  const back = { href: hrefOf('applications'), words: 'Back to your applications' };
  const moveTo = (record: ApplicationRecord, to: Stage) => {
    // Set by a move alone, so Undo changes the track with nothing drawn.
    setReached(goesFurther(record.stage, to) ? to : undefined);
    void moveCard(moving, id, to, { say: showToast, settled: () => undefined });
  };
  // One head, and one title in it, while it's read and once it is, so focus given the title as
  // the page opens stays.
  const head =
    reading === undefined
      ? {
          // The head's shape, line for line, so nothing under it moves once it's read.
          title: (
            <>
              <VisuallyHidden>Loading the application</VisuallyHidden>
              <Skeleton type="head" width="medium" />
            </>
          ),
          facts: <Skeleton type="lead" width="long" />,
          progress: <StageTrackHeld />,
          ways: <WayHeld />,
        }
      : reading === 'gone'
        ? { title: 'That application isn’t here', facts: <p>It may have been deleted.</p> }
        : headOf({
            opened: reading,
            now,
            reached,
            onMove: (to) => {
              moveTo(reading.record, to);
            },
          });
  return (
    <ThingPage
      page="Applications"
      named={named}
      head={<ThingHead back={back} titleId={named} titleRef={titled} {...head} />}
    >
      {reading !== 'gone' && (
        <div className={styles['detail']}>
          <ApplicationParts
            // Its interviews are read too before it's shown: one coming is what's next, and one
            // with no word since its last is said to have gone quiet.
            record={interviewsKept === undefined ? undefined : reading?.record}
            of={reading && cardOf(reading.record, reading.job)}
            now={now}
            changes={changes}
            interviews={interviewsKept ?? NONE}
            interviewChanges={interviewChanges}
            opened={asked === 'told' ? 'told' : undefined}
            found={found}
            look={look}
            writing={writing}
            onReject={() => {
              if (reading !== undefined) moveTo(reading.record, 'rejected');
            }}
            onDelete={
              onDelete === undefined || reading === undefined
                ? undefined
                : () => {
                    if (leaving !== undefined) return;
                    setLeaving(reading);
                    void onDelete(reading.record).then((deleted) => {
                      if (!deleted) setLeaving(undefined);
                    });
                  }
            }
          />
        </div>
      )}
    </ThingPage>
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
 * Its head once it's read: who it's for, where it stands on its way, then its ways, "Move" as the
 * white pill and "or" the way to the job (DESIGN 7, "A thing's head").
 */
function headOf({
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
  const toTheJob =
    job !== undefined ? (
      <ButtonLink variant="link" href={hrefOf('jobs', job.id)}>
        See the job
      </ButtonLink>
    ) : (
      record.address !== undefined && (
        <ButtonLink variant="link" href={record.address} target="_blank" rel="noreferrer">
          Open its page
        </ButtonLink>
      )
    );
  return {
    title: card.title,
    ...(about !== '' && { facts: <p>{about}</p> }),
    progress: <StageTrack record={record} now={now} reached={reached} />,
    ways: (
      <HeadWays
        main={
          <MoveMenu
            id={card.id}
            title={card.title}
            stage={card.stage}
            look="pill"
            onMove={(_id, to) => {
              onMove(to);
            }}
          />
        }
        others={toTheJob === false ? undefined : toTheJob}
      />
    ),
  };
}
