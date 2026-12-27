import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { flushSync } from 'react-dom';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { isOnBoard, type ListedJob } from '../../job-board/listed';
import { foundOnBoard, listingIn, type Job } from '../../jobs/job';
import { savedAs, searchOf } from '../../jobs/saved-searches';
import { takesWords } from '../../jobs/other-boards';
import {
  countriesAsked,
  finder,
  isSet,
  readAhead,
  type JobSearch,
  type LanguagesOf,
} from '../../jobs/search';
import { Highlighter } from '../../ui/components/Brand';
import { BrandFields } from '../../ui/components/BrandFields';
import { Button } from '../../ui/components/Button';
import { GlideScope } from '../../ui/components/Glide';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { NothingFound } from '../../ui/components/States';
import { Toasts } from '../../ui/components/Toast';
import type { QueueItem } from '../../queue/item';
import type { Letters } from '../documents/letters';
import type { Tailorings } from '../documents/tailorings';
import type { Live } from '../live';
import { openOf, useOpen } from '../router';
import type { NewJobs } from '../new-jobs';
import { PageBody, PageHead } from '../PageHead';
import type { Employer } from '../../feed/employer-board';
import { EmptyFeed } from './EmptyFeed';
import type { CloserReads } from './closer-reads';
import styles from './feed.module.css';
import { FeedList } from './FeedList';
import { ListPages } from './ListPages';
import { useBestJob, useFitOrder, type JobsOrder } from './fit-order';
import { FitScores, type FitInUse, type PostingsOf } from './fit-scores';
import { cameToBoard, feedAlone, type EveryJob, type JobBoard } from './job-board';
import { useBoardCard } from './use-board-card';
import { useBoardChoice } from './use-board-choice';
import { useBoardNews } from './use-board-news';
import { JobFilters } from './JobFilters';
import { jobsCount } from './jobs-count';
import { useTally } from './use-tally';
import { JobDetail } from './JobDetail';
import { JobsHead } from './JobsHead';
import { YourSearches, type SavedSearchServices } from './SavedSearches';
import { OrderPill } from './OrderPill';
import { OtherBoards } from './OtherBoards';
import type { Queueing } from './QueueAction';
import { SaveSearch } from './SaveSearch';
import { jobsAddress, openInstead, useJobsAddress } from './search-address';
import { SearchBar } from './SearchBar';
import { isWide, useWide } from './wide';
import { useSent } from './use-sent';
import { useWeek } from './use-week';
import { sinceWords, type CameSince, type SinceWords } from './since-words';
import { atCompanyOf } from './at-company';
import type { Card } from '../applications/board';
import type { GoalServices } from '../applications/WeeklyGoal';
import { logger } from '../../lib/logger';
import { pageOf } from '../../lib/pages';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';

/*
 * The feed's page (SPEC 4.3): every job fillfree keeps, newest first or best fit first. It's
 * read once as the page opens, and again only at the person's word, so the list never moves
 * under them while the background's refresh keeps more: "Show 3 new jobs" brings those in. The
 * first of all, with no list yet to move, come in by themselves.
 * Opening it is looking at the feed, so the rail's count goes, and what's new since the last
 * look says so.
 * Over the list, its search: the list shows what it finds, a page at a time, and the count line how
 * many of all.
 */

const NONE: readonly ListedJob[] = [];

/** How many jobs a page of the list has (DESIGN 7, "The jobs in pages"). */
const A_PAGE = 25;

/** What a search that finds nothing says. */
const NOTHING_FOUND = 'No jobs match this search.';

/** How long the count waits to be said, so it's said once, as the typing stops. */
const SAY_AFTER = 500;

/** How long the region stays empty before it's given the words, for screen readers to notice. */
const EMPTIED_FOR = 100;

/**
 * Words for a polite live region: what the count line says, once it has held for `SAY_AFTER`,
 * and only after the search has changed, or been read again as a page is turned, so opening the
 * page says nothing. The region is emptied first, at once rather than with the next render, which
 * could fold it into the words; so a new search with the same count is said again.
 */
function useSaidOnceSettled(words: string, search: JobSearch): string {
  const [said, setSaid] = useState('');
  const opened = useRef(search);
  useEffect(() => {
    if (search === opened.current) return;
    let refill: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      flushSync(() => {
        setSaid('');
      });
      refill = setTimeout(() => {
        setSaid(words);
      }, EMPTIED_FOR);
    }, SAY_AFTER);
    return () => {
      clearTimeout(timer);
      clearTimeout(refill);
    };
  }, [words, search]);
  return said;
}

/**
 * Shows the jobs that come while none is listed, `come` of them, with no word from the person: there's
 * nothing yet for them to move.
 */
function useFirstShown(come: number, show: () => Promise<void>): void {
  useEffect(() => {
    if (come > 0) void show();
  }, [come, show]);
}

/** What the feed's page reads, each a stand-in in tests. */
export interface FeedServices {
  /** Every job the feed kept, the newest first. */
  jobs: () => Promise<Job[]>;
  /** The job board's jobs, in the countries they chose, listed with the feed's. */
  jobBoard?: JobBoard | undefined;
  /** When the person last looked at the feed, before this look. */
  seenAt: () => Promise<number>;
  /** The jobs kept since the person last looked, and a way to say they have. */
  fresh: NewJobs;
  /** Looks for a job's own page on the employers' boards, keeps it, and gives the job as kept. */
  lookUp: (job: Job) => Promise<Job>;
  /** Where each job's application stands in the agent's queue, by the job's ID, kept read. */
  queued: Live<ReadonlyMap<string, QueueItem['state']>>;
  /** Puts a job's application in the queue, and takes it out again. */
  queueing: Queueing;
  /** The searches the person saved. */
  searches: SavedSearchServices;
  /** The fit against the profile in use, read once a look: none where there's no profile. */
  fitAgainst: () => Promise<FitInUse | undefined>;
  /** Each job's posting as kept, for its fit. */
  postings: PostingsOf;
  /** An AI's closer read of a job, beside its fit; none where the page doesn't offer it. */
  reads?: CloserReads | undefined;
  /** Each job's resume, tailored to it; none where the page doesn't offer it. */
  tailorings?: Pick<Tailorings, 'wayIn'> | undefined;
  /** Each job's cover letter; none where the page doesn't offer it. */
  letters?: Pick<Letters, 'wayIn'> | undefined;
  /** Setup's resume step, for a job's fit where there's no profile to measure against. */
  resumeVisit: string;
  /** The country of the profile in use, for the other boards' searches; none without one. */
  homeCountry?: (() => Promise<string | undefined>) | undefined;
  /** The employers whose boards the feed reads, for what an empty page says it reads. */
  employers?: (() => Promise<readonly Employer[]>) | undefined;
  /** Every application as its card, for the week the head counts and where each job stands. */
  board?: Live<readonly Card[] | 'unread' | undefined> | undefined;
  /** The weekly goal, read for the week's bar; it's set on the Applications page. */
  weeklyGoal?: GoalServices | undefined;
  /**
   * What came by itself since the dashboard was last open on an earlier day, read as the page
   * opens; none on a first visit.
   */
  cameSince?: (() => Promise<CameSince | undefined>) | undefined;
}

type Shown =
  | { is: 'loading' }
  | { is: 'failed' }
  /**
   * The jobs as read at `readAt`, the person's last look before this one, `since`, and the fit
   * against the profile in use, with each job's score, where there's a profile to measure.
   */
  | {
      is: 'shown';
      jobs: ListedJob[];
      /** The same, with what else is known of the ones on the job board. */
      every: EveryJob;
      since: number;
      readAt: number;
      fit?: FitInUse | undefined;
      scores?: FitScores | undefined;
      country?: string | undefined;
      /** What came since the last visit, as the head says it; none where nothing did. */
      came?: SinceWords | undefined;
    };

/** The job an address opens: by its ID, or as one of the listings it's kept as. */
function jobAt(address: string, jobs: readonly ListedJob[]): ListedJob | undefined {
  const listing = listingIn(address);
  return (
    jobs.find(({ id }) => id === address) ??
    (listing === undefined ? undefined : jobs.find(({ listed }) => listed.includes(listing)))
  );
}

/**
 * Rows held in their place while the jobs, or their order, come in, `waiting` said of them: nothing
 * where a line over them says it.
 */
function Rows({ waiting }: { waiting?: string }) {
  const rows = (
    <div className={styles['loading']} aria-hidden="true">
      {[0, 1, 2].map((each) => (
        <div key={each} className={styles['skeletonRow']}>
          <Skeleton type="body" width="long" />
          <Skeleton type="small" width="medium" />
        </div>
      ))}
    </div>
  );
  return waiting === undefined ? rows : <Loading label={waiting}>{rows}</Loading>;
}

export function JobsPage({
  jobs,
  jobBoard,
  seenAt,
  fresh,
  lookUp,
  queued,
  queueing,
  searches,
  fitAgainst,
  postings,
  reads,
  tailorings,
  letters,
  resumeVisit,
  homeCountry,
  employers,
  board,
  weeklyGoal,
  cameSince,
}: FeedServices) {
  const week = useWeek(board, weeklyGoal);
  const [shown, setShown] = useState<Shown>({ is: 'loading' });
  const kept = useSyncExternalStore(fresh.subscribe, fresh.count);
  const inQueue = useSyncExternalStore(queued.subscribe, queued.value);
  const { sent, read: boardRead } = useSent(board);
  const { search, order: chosen, page: asked, setSearch, setOrder, toFirstPage } = useJobsAddress();
  const searching = isSet(search);
  const all = shown.is === 'shown' ? shown.jobs : NONE;
  const readAt = shown.is === 'shown' ? shown.readAt : 0;
  const scores = shown.is === 'shown' ? shown.scores : undefined;
  // Compiled once a search, so typing over thousands of jobs stays quick; "Posted" counts back
  // from when the jobs were read, as the list is them as they were then.
  // Counted over every job read, as the head is, so it holds still while they search.
  const tally = useTally(scores, all);
  // A job from the feed alone says its languages in its posting, read for its fit: again once
  // they're all in, which is when there's a count.
  const languagesOf = useCallback<LanguagesOf>(
    (job) => job.said?.languages ?? (tally && scores?.languagesOf(job.id)),
    [scores, tally],
  );
  const fits = useMemo(() => finder(search, readAt, languagesOf), [search, readAt, languagesOf]);
  const found = useMemo(() => (searching ? all.filter(fits) : all), [all, fits, searching]);
  // Best fit first where the head is about fit, saying "N fit you well.", unless they chose an
  // order (DESIGN 7, "Heads that step back once learned"); none while the fits come in. Settled
  // once a visit, so new jobs shown or fits changing don't reorder the list under them.
  const worked =
    shown.is !== 'shown'
      ? undefined
      : scores === undefined
        ? 'newest'
        : tally && (tally.strong > 0 ? 'fit' : 'newest');
  const [own, setOwn] = useState<JobsOrder>();
  if (own === undefined && worked !== undefined) setOwn(worked);
  const order: JobsOrder | undefined = chosen ?? own ?? worked;
  // Best fit first only where there's a profile to measure; none while the fits come in.
  const byFit = order === 'fit' && scores !== undefined;
  const inFitOrder = useFitOrder(all, found, byFit ? scores : undefined);
  // The rows keep a column for the fits while they come in, and go without once none has one.
  const fitColumn = scores !== undefined && tally?.scored !== 0;
  // In fit order it waits for what's been sent too, as the best of them is one that hasn't.
  const fitted = boardRead ? inFitOrder : undefined;
  const listed = order === undefined ? undefined : byFit ? fitted : found;
  const best = useBestJob(byFit ? listed : undefined, scores, sent);
  const onThis = pageOf(asked, found.length, A_PAGE);
  const { page, pages, from, to } = onThis;
  const onPage = useMemo(() => listed?.slice(from, to), [listed, from, to]);
  // "New" only where it tells one job from another: where every job read is new, as on a first
  // look, no row says it.
  const lastLook = shown.is === 'shown' ? shown.since : 0;
  const lastBoard = shown.is === 'shown' ? shown.every.seenAt : 0;
  const isNew = useCallback(
    (job: Job) =>
      isOnBoard(job) ? cameToBoard(job, lastBoard) : job.createdAt > lastLook && !foundOnBoard(job),
    [lastLook, lastBoard],
  );
  const tellsApart = useMemo(() => all.some((job) => !isNew(job)), [all, isNew]);
  const countLine = searching
    ? `${figure(found.length)} of ${jobsCount(all.length)}`
    : jobsCount(all.length);
  // How many of those listed are new, beside the count, as their rows say "New" (DESIGN 7, "New
  // jobs, counted").
  const newCount = useMemo(
    () => (tellsApart ? found.filter(isNew).length : 0),
    [tellsApart, found, isNew],
  );
  const bar = useRef<HTMLDivElement>(null);
  const saved = useSyncExternalStore(searches.saved.subscribe, searches.saved.value);
  const inUse = savedAs(saved, search);
  // A search just saved, or put back, is focused once its pill shows.
  const [focusSaved, setFocusSaved] = useState<string>();
  const address = useOpen();
  // From 1440px a job opens beside the list, which keeps its place; under that, in its place.
  const wide = useWide();
  // Beside the list it's one of the jobs in it, so a search that doesn't find it puts it away, and
  // one that finds it again brings it back: the address keeps it. One gone from the feed says so.
  const openJob =
    address === undefined || shown.is !== 'shown'
      ? undefined
      : jobAt(address, [...all, ...shown.every.unlisted]);
  // One joined to a job they've kept is that job, wherever its own address is still.
  const open = openJob?.id ?? address;
  useEffect(() => {
    if (open !== undefined && open !== address) openInstead(open);
  }, [open, address]);
  const beside = wide && open !== undefined && (openJob === undefined || fits(openJob));
  // Its company's other jobs, where the job takes the list's place: beside it, the list has them.
  const atCompany = useMemo(
    () => (open === undefined || wide ? NONE : atCompanyOf(all, open)),
    [all, open, wide],
  );
  const listShown = open === undefined || wide;
  const named = useRef<HTMLHeadingElement>(null);
  // Where the list was scrolled to, kept while it's shown, and the job whose title takes focus
  // back on the list once it's drawn: the one just closed.
  const listScroll = useRef(0);
  const before = useRef(open);
  const wasWide = useRef(wide);
  const wasBeside = useRef(beside);
  const [returning, setReturning] = useState<string>();
  // The job just brought beside the list, and how: opened there by a press or by a search that
  // finds it again, or in another's place. Not as the page opens with one, nor as the window
  // crosses 1440px: nothing was asked for.
  const [arrived, setArrived] = useState<{ job: string; how: 'opened' | 'other' }>();
  const returned = useCallback(() => {
    setReturning(undefined);
  }, []);
  const addressOf = useCallback(
    (id: string) => jobsAddress(search, { open: id, order: chosen, page }),
    [search, chosen, page],
  );

  useEffect(() => {
    if (!listShown) return;
    // Not once a job takes the list's place: the page grown shorter under the list scrolls it too.
    const keep = () => {
      if (openOf(location.hash) === undefined || isWide()) listScroll.current = scrollY;
    };
    keep();
    addEventListener('scroll', keep, { passive: true });
    return () => {
      removeEventListener('scroll', keep);
    };
  }, [listShown]);

  // A job opened shows from its top, with focus on its title; back on the list, the list is
  // where it was, and the job's title takes focus. Beside the list, the list hasn't moved.
  useLayoutEffect(() => {
    const was = before.current;
    const widened = wasWide.current !== wide;
    before.current = open;
    wasWide.current = wide;
    if (shown.is !== 'shown') return;
    const wasThere = wasBeside.current;
    wasBeside.current = beside;
    // The window crossing 1440px with a job open: the job takes the list's place from its top,
    // or the list comes back beside it where it was.
    if (was === open) {
      if (open !== undefined && widened) {
        setArrived(undefined);
        scrollTo(0, wide ? listScroll.current : 0);
      } else if (open !== undefined && beside && !wasThere) {
        setArrived({ job: open, how: 'opened' });
      }
      return;
    }
    if (open !== undefined) {
      setArrived(wide ? { job: open, how: wasThere ? 'other' : 'opened' } : undefined);
      if (!wide) scrollTo(0, 0);
      named.current?.focus({ preventScroll: true });
    } else if (was !== undefined) {
      if (!wide) scrollTo(0, listScroll.current);
      setReturning(was);
    }
  }, [open, shown.is, wide, beside]);

  // A page turned to by a press shows from the list's top, with focus on its first job's title. One
  // that back turns to is where the browser had it.
  const over = useRef<HTMLDivElement>(null);
  const turningTo = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (turningTo.current !== page) return;
    turningTo.current = undefined;
    // Never down to it, from the end of a page short enough to show it already.
    if ((over.current?.getBoundingClientRect().top ?? 0) < 0) over.current?.scrollIntoView();
    setReturning(onPage?.[0]?.id);
  }, [page, onPage]);

  // Every job, and that they've been seen as they were read, not after: one kept in between is still
  // new, and comes in with "Show new jobs".
  const readEvery = useCallback(
    async (since: number): Promise<EveryJob> => {
      const kept = await jobs();
      // The feed's are still listed where the board's can't be read.
      const every =
        (await jobBoard?.read(kept).catch((error: unknown) => {
          logger.warn('Jobs: the job board couldn’t be read', error);
          return undefined;
        })) ?? feedAlone(kept);
      fresh.seen(kept.find((job) => !foundOnBoard(job))?.createdAt ?? since);
      if (every.at !== undefined && every.places.length > 0) jobBoard?.seen(every.at);
      return every;
    },
    [jobs, jobBoard, fresh],
  );

  useEffect(() => {
    const gone = new AbortController();
    void (async () => {
      try {
        // What's new is new since the look before this one, so that's read before this look.
        const since = await seenAt();
        // A profile that can't be read leaves the list without fits, not without jobs.
        const [every, fit, country, came] = await Promise.all([
          readEvery(since),
          fitAgainst().catch(() => undefined),
          homeCountry?.().catch(() => undefined),
          cameSince?.().catch(() => undefined),
        ]);
        const scores = fit && new FitScores(fit.of, postings, jobBoard);
        if (!gone.signal.aborted) {
          const readAt = Date.now();
          setShown({
            is: 'shown',
            jobs: every.jobs,
            every,
            since,
            readAt,
            fit,
            scores,
            country,
            came: came && sinceWords(came, readAt),
          });
        }
      } catch {
        if (!gone.signal.aborted) setShown({ is: 'failed' });
      }
    })();
    return () => {
      gone.abort();
    };
  }, [readEvery, seenAt, jobBoard, fitAgainst, postings, homeCountry, cameSince]);

  // Every job's fit, for the head's count, after the rows on screen have asked for theirs. Then its
  // words, so a search's first key is answered as soon as the rest.
  useEffect(() => {
    const gone = new AbortController();
    void (async () => {
      await scores?.askAll(all, gone.signal);
      await readAhead(all, gone.signal);
    })();
    return () => {
      gone.abort();
    };
  }, [scores, all]);

  const showNew = useCallback(async () => {
    const every = await readEvery(lastLook).catch(() => undefined);
    if (every === undefined) return;
    // What came since they last looked is still what came since then.
    setShown((now) =>
      now.is === 'shown'
        ? {
            ...now,
            jobs: every.jobs,
            every: { ...every, seenAt: now.every.seenAt },
            readAt: Date.now(),
          }
        : now,
    );
  }, [readEvery, lastLook]);
  const onBoard = useBoardNews(jobBoard, shown.is === 'shown' ? shown.every : undefined, showNew);
  const waiting = kept + onBoard;
  const cardHadFocus = useRef(false);
  const cardGone = useCallback((hadFocus: boolean) => {
    cardHadFocus.current = hadFocus;
  }, []);
  const { card, said: listedNow } = useBoardCard(
    jobBoard,
    shown.is === 'shown' ? shown.every : undefined,
    cardGone,
  );
  // They carry on from where they named the country that's now among theirs: the place they typed,
  // or the filter for a remote job from it.
  const toCountry = () => {
    const typed = countriesAsked({ where: search.where ?? '' }).length > 0;
    if (typed) bar.current?.querySelectorAll('input').item(1).focus();
    else over.current?.querySelector('button')?.focus();
  };
  // While the card waits for what they chose, it says so, and nothing else does.
  const choice = useBoardChoice(
    jobBoard,
    shown.is === 'shown' && card === undefined ? shown.every : undefined,
    { search, nothing: found.length === 0, onAdded: toCountry },
  );
  const { toAdd } = choice;
  // Nothing's said of what a search finds before the jobs it's for are here.
  const awaited = found.length === 0 && choice.awaited === true;
  const offered = toAdd && `${toAdd.title} ${toAdd.has}`;
  const foundNone = awaited ? '' : (offered ?? NOTHING_FOUND);
  const pageLine = pages > 1 ? `Page ${figure(page)} of ${figure(pages)}` : undefined;
  const said = useSaidOnceSettled(
    found.length === 0 ? foundNone : [countLine, pageLine, offered].filter(Boolean).join('. '),
    search,
  );
  const asking = card !== undefined;
  useEffect(() => {
    // The card had the keyboard, and has gone: the search over the jobs has it next.
    if (!asking && cardHadFocus.current) bar.current?.querySelector('input')?.focus();
  }, [asking]);
  useFirstShown(shown.is === 'shown' && all.length === 0 ? waiting : 0, showNew);

  // A job on the board opened: kept, with its posting from its employer's board. Where it's one the
  // feed kept from elsewhere, that one is opened in its place, whether or not it's listed yet.
  const postingOf = useCallback(
    async (job: Job) => {
      const opened = await jobBoard?.open(job);
      if (opened !== undefined && opened.job.id !== job.id) {
        const as: ListedJob = { ...opened.job, ...(isOnBoard(job) && { said: job.said }) };
        setShown((now) => {
          if (now.is !== 'shown') return now;
          const isListed = now.jobs.some(({ id }) => id === as.id);
          const rest = isListed ? now.jobs.filter((each) => each !== job) : now.jobs;
          const jobs = rest.map((each) => (each === job || each.id === as.id ? as : each));
          return { ...now, jobs };
        });
        // Unless they've gone elsewhere while its employer's board was asked.
        if (openOf(location.hash) === job.id) openInstead(as.id);
      }
      return opened?.posting;
    },
    [jobBoard],
  );
  const ofBoard = useMemo(
    () => jobBoard && { asks: jobBoard.asks, posting: postingOf },
    [jobBoard, postingOf],
  );

  const toFirstField = () => {
    bar.current?.querySelector('input')?.focus();
  };

  // The way pressed goes with the search, so the person carries on from its first field.
  const clear = () => {
    setSearch({});
    toFirstField();
  };

  /** A job looked for, as kept: in its place in the list. */
  const find = async (job: Job) => {
    const kept = await lookUp(job);
    setShown((now) =>
      now.is === 'shown'
        ? { ...now, jobs: now.jobs.map((each) => (each.id === kept.id ? kept : each)) }
        : now,
    );
  };

  if (shown.is === 'loading') {
    return (
      <>
        <PageHead title="Jobs" counting band />
        <PageBody reading>
          <Rows waiting="Loading your jobs" />
        </PageBody>
      </>
    );
  }
  if (shown.is === 'failed') {
    return (
      <PageBody plain="Jobs">
        <Failure error={ERRORS.jobsUnread} className={styles['problem']} step="jobs" />
      </PageBody>
    );
  }
  // A job open beside the list stays open as its pages are turned.
  const pageAddress = (to: number) => jobsAddress(search, { open, order: chosen, page: to });
  const detail = (id: string) => (
    <JobDetail
      key={id}
      job={openJob ?? 'gone'}
      fit={shown.fit}
      reads={reads}
      tailorings={tailorings}
      letters={letters}
      resumeVisit={resumeVisit}
      postings={postings}
      board={ofBoard}
      theirs={shown.every.theirs}
      readAt={shown.readAt}
      back={jobsAddress(search, { order: chosen, page })}
      beside={beside}
      arrived={arrived?.job === id ? arrived.how : undefined}
      heading={named}
      find={find}
      queued={inQueue.get(id)}
      sent={sent.get(id)}
      learned={boardRead ? sent.size > 0 : undefined}
      queueing={queueing}
      atCompany={atCompany}
      addressOf={addressOf}
    />
  );
  if (open !== undefined && !wide) {
    return (
      <>
        {detail(open)}
        <Toasts />
      </>
    );
  }
  if (shown.jobs.length === 0) {
    return (
      <>
        <PageHead
          title="Jobs"
          line={
            <>
              no jobs <Highlighter size="step">yet.</Highlighter>
            </>
          }
          sentence="Every 20 minutes, fillfree fills this from the job boards you pick."
          picture={<BrandFields still />}
        />
        <PageBody empty>
          {/* The card is in the same place here as over the list, so it's the same card, with what
              they've ticked, once the first jobs come in under it. */}
          <GlideScope className={styles['feed']} ready of={[asking, choice.line === undefined]}>
            {card}
            {!asking && choice.line}
            {!asking && <EmptyFeed employers={employers} />}
            <Toasts />
          </GlideScope>
        </PageBody>
      </>
    );
  }
  return (
    <>
      <JobsHead
        jobs={shown.jobs}
        fit={shown.fit}
        scores={shown.scores}
        resumeVisit={resumeVisit}
        week={week}
        since={shown.came}
        countries={choice.countries}
      >
        <SearchBar
          ref={bar}
          saved={
            <YourSearches
              searches={searches}
              saved={saved}
              inUse={inUse?.id}
              jobs={shown.jobs}
              isNew={isNew}
              now={shown.readAt}
              focus={focusSaved}
              onFocus={setFocusSaved}
              onUse={(chosen) => {
                setSearch(searchOf(chosen));
              }}
              onEmptied={toFirstField}
            />
          }
          search={search}
          onChange={setSearch}
        />
      </JobsHead>
      <PageBody>
        {/* What a search changes moves, the list as one with what's in it (DESIGN 5.4, "The jobs
            list moves with its search"). */}
        <GlideScope
          className={styles['feed']}
          ready={listed !== undefined}
          of={[listed, beside, searching, inQueue, asking, choice.line === undefined]}
        >
          {card}
          {choice.line}
          {/* The filters, then a line of the list's own: how many it has, what to do with a search,
              and the order it's in (DESIGN 7, "Filters for moving and starting out"). */}
          <div ref={over} className={styles['overList']}>
            <JobFilters
              search={search}
              jobs={shown.jobs}
              home={shown.country}
              speaks={shown.fit?.speaks}
              languagesOf={languagesOf}
              onChange={setSearch}
            />
            <div className={styles['countLine']}>
              <div className={styles['counted']}>
                <p className={styles['count']}>{countLine}</p>
                {newCount > 0 && <p className={styles['newCount']}>{figure(newCount)} new</p>}
                {pageLine !== undefined && <p className={styles['onPage']}>{DOT + pageLine}</p>}
              </div>
              <VisuallyHidden role="status">{said}</VisuallyHidden>
              <VisuallyHidden role="status">{listedNow}</VisuallyHidden>
              {(searching || waiting > 0) && (
                <div className={styles['searched']} data-glide>
                  {/* With nothing found, the state's own "Clear search" is the way. */}
                  {searching && found.length > 0 && (
                    <Button variant="link" onPress={clear}>
                      Clear search
                    </Button>
                  )}
                  {searching && inUse === undefined && (
                    <SaveSearch
                      search={search}
                      saved={saved}
                      onSave={searches.save}
                      onSaved={(kept) => {
                        setFocusSaved(kept.id);
                      }}
                    />
                  )}
                  {takesWords(search) && <OtherBoards search={search} country={shown.country} />}
                  {waiting > 0 && (
                    <Button
                      variant="secondary"
                      onPress={() => {
                        toFirstPage();
                        void showNew();
                      }}
                    >
                      {waiting === 1 ? 'Show 1 new job' : `Show ${figure(waiting)} new jobs`}
                    </Button>
                  )}
                </div>
              )}
              {scores !== undefined && order !== undefined && (
                <div className={styles['order']}>
                  <OrderPill order={order} onChange={setOrder} />
                </div>
              )}
            </div>
          </div>
          {/* One element open or not, so the list stays as it is when a job opens beside it. */}
          <div className={beside ? styles['beside'] : undefined} data-glide>
            {awaited ? (
              <Rows />
            ) : found.length === 0 ? (
              <div data-glide>
                {toAdd === undefined ? (
                  <NothingFound
                    title={NOTHING_FOUND}
                    action={{ label: 'Clear search', onPress: clear }}
                  >
                    Try fewer words, or fewer filters.
                  </NothingFound>
                ) : (
                  <NothingFound
                    title={toAdd.title}
                    action={toAdd.action}
                    after={{ label: 'Clear search', onPress: clear }}
                  >
                    {toAdd.has}
                  </NothingFound>
                )}
              </div>
            ) : onPage === undefined ? (
              <Rows
                waiting={order === 'fit' ? 'Putting the best fits first' : 'Working out each fit'}
              />
            ) : (
              <div>
                <FeedList
                  jobs={onPage}
                  before={from}
                  count={found.length}
                  theirs={shown.every.theirs}
                  isNew={tellsApart ? isNew : undefined}
                  readAt={shown.readAt}
                  scores={shown.scores}
                  best={best}
                  fitColumn={fitColumn}
                  addressOf={addressOf}
                  current={open}
                  picking={beside}
                  focusOn={returning}
                  onFocused={returned}
                  find={find}
                  queued={inQueue}
                  sent={sent}
                  queueing={queueing}
                />
                <ListPages
                  at={onThis}
                  count={found.length}
                  addressOf={pageAddress}
                  onTurn={(to) => {
                    turningTo.current = to;
                  }}
                />
              </div>
            )}
            {beside && detail(open)}
          </div>
          <Toasts />
        </GlideScope>
      </PageBody>
    </>
  );
}
