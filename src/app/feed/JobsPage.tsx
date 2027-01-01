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
import { Trouble } from '../../errors/Trouble';
import type { AllOf, CompanyNamed, JobsOrder, RowOf } from '../../job-board/job-list';
import { isOnBoard, type ListedJob } from '../../job-board/listed';
import type { Job } from '../../jobs/job';
import { companyAsked } from '../../jobs/company-asked';
import { savedAs, searchOf } from '../../jobs/saved-searches';
import { takesWords } from '../../jobs/other-boards';
import {
  inEveryCountry,
  isSet,
  type JobSearch,
  mayFind,
  saysWhere,
  searchQuery,
} from '../../jobs/search';
import { Highlighter } from '../../ui/components/Brand';
import { BrandFields } from '../../ui/components/BrandFields';
import { Button } from '../../ui/components/Button';
import { GlideScope } from '../../ui/components/Glide';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { Toasts } from '../../ui/components/Toast';
import type { QueueItem } from '../../queue/item';
import type { Letters } from '../documents/letters';
import type { Tailorings } from '../documents/tailorings';
import type { Live } from '../live';
import { openOf, useOpen, usePressed } from '../router';
import type { NewJobs } from '../new-jobs';
import { PageBody, PageHead } from '../PageHead';
import type { Employer } from '../../feed/employer-board';
import { EmptyFeed } from './EmptyFeed';
import type { CloserReads } from './closer-reads';
import styles from './feed.module.css';
import { FeedList } from './FeedList';
import { ListPages } from './ListPages';
import type { ListAsLeft } from './as-left';
import type { AskedJob, AskedJobs, AskedPage } from './asked-jobs';
import type { FitInUse, PostingsOf, Tally } from './fit-scores';
import type { JobBoard } from './job-board';
import { A_PAGE, opensIn } from './opens-in';
import type { ReadAs, ReadJobs } from './read-jobs';
import { useBoardChoice } from './use-board-choice';
import { useBoardNews } from './use-board-news';
import { useEmptyBoard } from './use-empty-board';
import { useKeptAsLeft } from './use-as-left';
import { type AllowSite, useLookFor } from './use-look-for';
import { useReached } from './use-reached';
import type { LookFor } from './look-for';
import { companyTyped, lookWords, roleAt } from './look-for-words';
import { LookForThem } from './LookForThem';
import { JobFilters } from './JobFilters';
import { elsewhereWords, jobsCount } from './jobs-count';
import { MoreElsewhere } from './MoreElsewhere';
import { JobDetail, type OthersOfJob } from './JobDetail';
import { JobsHead } from './JobsHead';
import { useAnswer } from './use-answer';
import { YourSearches, type SavedSearchServices } from './SavedSearches';
import { OrderPill } from './OrderPill';
import { isEmptyNow, noneFound, ofCompany } from './none-words';
import { NoneFound } from './NoneFound';
import { OfCompany } from './OfCompany';
import { OtherBoards } from './OtherBoards';
import type { Queueing } from './QueueAction';
import { SaveSearch } from './SaveSearch';
import { jobsAddress, openInstead, useJobsAddress } from './search-address';
import { SearchBar } from './SearchBar';
import { isWide, useWide } from './wide';
import { useSent } from './use-sent';
import { useWeek } from './use-week';
import { sinceWords, type CameSince, type SinceWords } from './since-words';
import type { Card } from '../applications/board';
import type { GoalServices } from '../applications/WeeklyGoal';
import { DOT } from '../../lib/text';
import { pageOf } from '../../lib/pages';
import { figure } from '../../lib/written-in';

/*
 * The feed's page (SPEC 4.3): every job fillfree keeps, newest first or best fit first. It's
 * read once as the page opens, and again as "Jobs" is pressed in the rail, so the list never moves
 * under them while the background's refresh keeps more, and nothing counts those. The first of all,
 * with no list yet to move, come in by themselves.
 * Opening it is looking at the feed, and what's new since the last look says so on its row.
 * Over the list, its search: the list shows what it finds, a page at a time, and the count line how
 * many of all.
 */

/** How many of its company's other jobs a job's page lists. */
const AT_COMPANY = 3;

/** How long the count waits to be said, so it's said once, as the typing stops. */
const SAY_AFTER = 500;

/** How long the region stays empty before it's given the words, for screen readers to notice. */
const EMPTIED_FOR = 100;

/**
 * Words for a polite live region: what the count line says, once it has held for `SAY_AFTER`,
 * and only after the list is another one, by its search or its page, so opening the page says
 * nothing. The region is emptied first, at once rather than with the next render, which
 * could fold it into the words; so a new search with the same count is said again.
 */
function useSaidOnceSettled(words: string, list: string): string {
  const [said, setSaid] = useState('');
  // Undefined once the list has been another one, so going back to the one it opened with is said.
  const opened = useRef<string | undefined>(list);
  useEffect(() => {
    if (list === opened.current) return;
    opened.current = undefined;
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
  }, [words, list]);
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
  /** Reads every job there is: the feed's, and the job board's. */
  read: ReadJobs;
  /** The list as it was left, to open with while they're read. */
  asLeft?: ListAsLeft | undefined;
  /** The job board's jobs, in the countries they chose, listed with the feed's. */
  jobBoard?: JobBoard | undefined;
  /** When the person last looked at the feed, before this look. */
  seenAt: () => Promise<number>;
  /** The jobs kept since the person last looked, and a way to say they have. */
  fresh: NewJobs;
  /** Looks for a job's own page on the employers' boards, keeps it, and gives the job as kept. */
  lookUp: (job: Job) => Promise<Job>;
  /** Looks for a company on the job boards, by its name, and keeps the jobs it has there. */
  lookFor?: LookFor | undefined;
  /** Asks the browser for a company's own site, straight from a press. */
  allowSite?: AllowSite | undefined;
  /** Where each job's application stands in the agent's queue, by the job's ID, kept read. */
  queued: Live<ReadonlyMap<string, QueueItem['state']>>;
  /** Puts a job's application in the queue, and takes it out again. */
  queueing: Queueing;
  /** The searches the person saved. */
  searches: SavedSearchServices;
  /** The fit against the profile in use, read once a look: none where there's no profile. */
  fitAgainst: () => Promise<FitInUse | undefined>;
  /** Each job's posting as kept. */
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

/** A page of the list, and what it was asked for. */
interface Listed extends AskedPage {
  jobs: AskedJobs;
  /** How many times they'd told of something new by then. */
  asOf: number;
  search: JobSearch;
  inOrder: JobsOrder;
  isReady: boolean;
}

/** The jobs as they were read, and what was read with them. */
interface ShownJobs {
  is: 'shown';
  jobs: AskedJobs;
  /** What there was among them then, till it's asked again. */
  all: AllOf;
  /** The page of them asked for with the first jobs of all, which show with it. */
  first?: Listed | undefined;
  /** The one the address opened then: none where there's none there. */
  opened: { at: string | undefined; row: RowOf | undefined };
  /** The fit against the profile in use, where there's one to measure. */
  fit?: FitInUse | undefined;
  country?: string | undefined;
  /** What came since the last visit, as the head says it; none where nothing did. */
  came?: SinceWords | undefined;
}

type Shown = { is: 'loading' } | { is: 'failed' } | ShownJobs;

const NOTHING: AllOf = {
  ...{ count: 0, everywhere: 0, hasKept: false, boards: 0 },
  ...{ sources: [], currencies: [], languages: [] },
};
const NO_OTHERS: OthersOfJob = { jobs: [], count: 0 };
const NO_PAGES = pageOf(1, 0, A_PAGE);

const askAll = (jobs: AskedJobs) => jobs.all();

/** The job the address opens now, among these. */
async function openedIn(jobs: AskedJobs): Promise<ShownJobs['opened']> {
  const at = openOf(location.hash);
  return { at, row: at === undefined ? undefined : await jobs.jobAt(at) };
}

/**
 * How many jobs have a score and fit well, once every one is worked out; after that, the last count
 * until the next is in, so more jobs coming in don't blank the line.
 */
function useTally({ count, tally }: AllOf): Tally | undefined {
  const [kept, setKept] = useState<Tally>();
  // No jobs is no count to hold on to: the first that come are counted as on opening the page.
  const now = count === 0 ? undefined : tally;
  if (now !== undefined && (now.scored !== kept?.scored || now.strong !== kept.strong)) {
    setKept(now);
  }
  return now ?? kept;
}

/** Rows held in their place while the jobs, or their order, come in, `waiting` said of them. */
function Rows({ waiting }: { waiting: string }) {
  return <Loading label={waiting}>{ROW_LINES}</Loading>;
}

/** The first rows' places, a role's line over its company's. */
const ROW_LINES = (
  <div className={styles['loading']}>
    {[0, 1, 2].map((each) => (
      <div key={each} className={styles['skeletonRow']}>
        <Skeleton type="body" width="long" />
        <Skeleton type="small" width="medium" />
      </div>
    ))}
  </div>
);

export function JobsPage({
  read,
  asLeft,
  jobBoard,
  seenAt,
  fresh,
  lookUp,
  lookFor,
  allowSite,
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
  const { search, order: chosen, page: asked, setSearch, setOrder } = useJobsAddress();
  const searching = isSet(search);
  const now = shown.is === 'shown' ? shown : undefined;
  const asks = now?.jobs;
  const counted = useAnswer(asks, askAll);
  const all = (counted?.jobs === asks ? counted?.is : undefined) ?? now?.all ?? NOTHING;
  // Counted over every job read, as the head is, so it holds still while they search.
  const tally = useTally(all);
  // Best fit first where the head is about fit, saying "N fit you well.", unless they chose an
  // order (DESIGN 7, "Heads that step back once learned"). Settled once a visit, so new jobs shown or
  // fits changing don't reorder the list under them: so by these jobs' own count, not one held on to.
  const worked = now && opensIn(now.jobs.read, now.fit, all.count === 0 ? undefined : all.tally);
  const [own, setOwn] = useState<{ order: JobsOrder; isOfLeft: boolean }>();
  // What the list as it was left opened in stands only until the jobs there are now settle it, and for
  // its own rows alone (`left`), so none of theirs show in one order and then in another.
  const [left, setLeft] = useState<Listed>();
  const isOfLeft = asks?.read.isAsLeft === true;
  const isToSettle = own === undefined || (own.isOfLeft && !isOfLeft);
  if (isToSettle && worked !== undefined) setOwn({ order: worked, isOfLeft });
  else if (isToSettle && own !== undefined && all.count === 0) setOwn(undefined);
  // Where their countries have none there's no fit to go by, and never will be: those elsewhere come
  // the newest first. That's no order to settle on, as theirs can still come.
  const unsettled = now !== undefined && all.count === 0 ? 'newest' : undefined;
  const openedInOrder = isToSettle && left === undefined ? undefined : own?.order;
  const settled = chosen ?? openedInOrder ?? worked;
  const order: JobsOrder | undefined = settled ?? unsettled;
  // Best fit first only where there's a profile to measure.
  const byFit = order === 'fit' && now?.fit !== undefined;
  const inOrder: JobsOrder = byFit ? 'fit' : 'newest';
  // The rows keep a column for the fits while they come in, and go without once none has one.
  const fitColumn = now?.fit !== undefined && tally?.scored !== 0;
  const sentNow = useRef(sent);
  useEffect(() => {
    sentNow.current = sent;
  }, [sent]);
  // What had been sent as the list was put in order, so a job sent from its card stays the best of
  // it, whichever page is asked for, until the list is another one.
  const sentThen = useRef<{ jobs: AskedJobs; list: string; ids: ReadonlySet<string> }>(undefined);
  // In fit order it waits for what's been sent too, as the best of them is one that hasn't.
  const isReady = !byFit || boardRead;
  const askPage = useCallback(
    async (jobs: AskedJobs): Promise<Listed> => {
      const asOf = jobs.version();
      const list = [asOf, inOrder, isReady, searchQuery(search)].join(' ');
      if (sentThen.current?.jobs !== jobs || sentThen.current.list !== list) {
        sentThen.current = { jobs, list, ids: new Set(sentNow.current.keys()) };
      }
      const page = await jobs.page({
        ...{ search, order: inOrder, page: asked, size: A_PAGE, sent: sentThen.current.ids },
      });
      return { ...page, jobs, asOf, search, inOrder, isReady };
    },
    [search, inOrder, asked, isReady],
  );
  const askPageNow = useRef(askPage);
  useEffect(() => {
    askPageNow.current = askPage;
  }, [askPage]);
  const answered = useAnswer(asks, askPage)?.is;
  const lastListed = answered?.jobs === asks ? answered : (now?.first ?? answered);
  // The list as it was left stays until there's another with its rows, in the order that's settled:
  // the first of what there is now can have none, while the fits of the jobs they've kept are worked
  // out, and those say the order.
  const isLeft = lastListed?.jobs.read.isAsLeft === true;
  const isSettled = !isToSettle || (chosen ?? unsettled) !== undefined;
  const isInOrder = isSettled && lastListed?.inOrder === inOrder;
  const isTaken = !isLeft && isInOrder && lastListed.rows !== undefined;
  if (isLeft ? left !== lastListed : isTaken && left !== undefined) {
    setLeft(isLeft ? lastListed : undefined);
  }
  const listed = isTaken ? lastListed : (left ?? lastListed);
  // The first rows shown are in the order it opens with: after that, the ones before stay until the
  // next are here. An empty list has none, so the first jobs of all still come in that order.
  const [isOut, setIsOut] = useState(false);
  const inThat = listed?.inOrder === inOrder;
  const canShow = order !== undefined && listed?.isReady === true && (isOut || inThat);
  const hasRows = (listed?.rows?.length ?? 0) > 0;
  if (canShow && !isOut && (settled !== undefined || hasRows)) setIsOut(true);
  const onPage = canShow ? listed.rows : undefined;
  // Kept as it would open now, before any search and with every fit known, so it's there the next time.
  const isPlain = listed !== undefined && !isSet(listed.search) && listed.at.page === 1;
  const isAsOpened = isPlain && listed.inOrder === worked && listed.jobs === asks;
  const opensWith = isAsOpened ? listed : undefined;
  useKeptAsLeft(asLeft, now?.fit, all, opensWith);
  // What the list is of, whichever page of it is shown, so its rows glide only as that changes.
  const listedFor = listed && String(searchQuery(listed.search));
  const listedAs = [listed?.jobs, listed?.asOf, listedFor, listed?.inOrder];
  const onThis = listed?.at ?? NO_PAGES;
  const { page, pages, from } = onThis;
  const { found = 0, rowCount = 0 } = listed ?? {};
  const isOfSearch = listed !== undefined && isSet(listed.search);
  // Out of the ones it looks among: every country's, where it says where.
  const among = listed !== undefined && saysWhere(listed.search) ? all.everywhere : all.count;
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
  const askOpen = useCallback(
    async (jobs: AskedJobs) => ({
      at: address,
      row: address === undefined ? undefined : await jobs.jobAt(address),
    }),
    [address],
  );
  const foundOpen = useAnswer(asks, askOpen);
  // Until these jobs have answered, it's the one asked for with them, where that's still the address:
  // the ones before may not have had it.
  const lastOpened =
    foundOpen?.jobs !== asks && now?.opened.at === address
      ? now?.opened
      : (foundOpen?.is ?? now?.opened);
  // One of the rows opens at once. Until another's found, what was open stays.
  const inRows = onPage?.find(({ job }) => job.id === address);
  const opened =
    address === undefined || (lastOpened?.at !== address && inRows !== undefined)
      ? { at: address, row: inRows }
      : (lastOpened ?? { at: address, row: undefined });
  const openRow: AskedJob | undefined = opened.row;
  const openJob = openRow?.job;
  // One joined to a job they've kept is that job, wherever its own address is still.
  const open = openJob?.id ?? opened.at;
  const isAnswered = opened.at === address;
  useEffect(() => {
    if (isAnswered && open !== undefined && open !== address) openInstead(open);
  }, [isAnswered, open, address]);
  // One found by the search as the list is, though it's on another page.
  const isFound = useMemo(
    () =>
      mayFind(search, asks?.read.readAt ?? 0, (job) => job.said?.languages ?? openRow?.languages),
    [search, asks, openRow],
  );
  const beside = wide && open !== undefined && (openJob === undefined || isFound(openJob));
  // What else it is, and its company's other jobs where it takes the list's place: beside it, the
  // list has them.
  const itsCompany = wide ? undefined : openJob?.company;
  const askOthers = useCallback(
    async (jobs: AskedJobs) => {
      if (open === undefined) return { of: open, ...NO_OTHERS };
      const [places, atCompany] = await Promise.all([
        jobs.othersOf(open),
        itsCompany === undefined
          ? NO_OTHERS
          : jobs.atCompanyOf({ id: open, company: itsCompany }, AT_COMPANY),
      ]);
      return { of: open, places, ...atCompany };
    },
    [open, itsCompany],
  );
  const others = useAnswer(asks, askOthers)?.is;
  const othersOfIt = others !== undefined && others.of === open ? others : NO_OTHERS;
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

  // The page a press turns to, of this list or of another, until its jobs are here.
  const turningTo = useRef<number>(undefined);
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
    } else if (was !== undefined && turningTo.current !== undefined) {
      // To another list than the one it was opened from.
      scrollTo(0, 0);
    } else if (was !== undefined) {
      if (!wide) scrollTo(0, listScroll.current);
      setReturning(was);
    }
  }, [open, shown.is, wide, beside]);

  // A page turned to by a press shows from the list's top, with focus on its first job's title. One
  // that back turns to is where the browser had it.
  const over = useRef<HTMLDivElement>(null);
  const toFirst = (first: string) => {
    // Never down to it, from the end of a page short enough to show it already.
    if ((over.current?.getBoundingClientRect().top ?? 0) < 0) over.current?.scrollIntoView();
    setReturning(first);
  };
  useLayoutEffect(() => {
    const first = onPage?.[0]?.job.id;
    // Where there are none it's over: the first of another search isn't the one it was for.
    if (onPage !== undefined && found === 0) turningTo.current = undefined;
    // Jobs just kept are listed once their fits are worked out, so there can be some and none here.
    if (first === undefined || turningTo.current !== page) return;
    turningTo.current = undefined;
    toFirst(first);
  }, [page, onPage, found]);

  // Every job, and that they've been seen as they were read, not after: one kept in between is still
  // new, and is there the next time.
  const readEvery = useCallback(
    async (as: ReadAs): Promise<AskedJobs> => {
      const jobs = await read(as);
      const { newest, places, at } = jobs.read;
      fresh.seen(newest ?? as.since);
      if (places.length > 0) jobBoard?.seen(at);
      return jobs;
    },
    [read, jobBoard, fresh],
  );

  useEffect(() => {
    const gone = new AbortController();
    // Whether it's known what jobs there are now, or that they can't be read.
    let isSettled = false;
    void (async () => {
      try {
        // What's new is new since the look before this one, so that's read before this look.
        const since = await seenAt();
        // A profile that can't be read leaves the list without fits, not without jobs.
        const measured = fitAgainst().catch(() => undefined);
        const beside = Promise.all([
          measured,
          homeCountry?.().catch(() => undefined),
          cameSince?.().catch(() => undefined),
        ]);
        const show = async (jobs: AskedJobs) => {
          const [all, opened, [fit, country, came]] = await Promise.all([
            jobs.all(),
            openedIn(jobs),
            beside,
          ]);
          const isNow = jobs.read.isAsLeft !== true;
          if (gone.signal.aborted || (isSettled && !isNow)) return;
          isSettled ||= isNow;
          setShown({
            ...{ is: 'shown', jobs, all, opened, fit, country },
            came: came && sinceWords(came, jobs.read.readAt),
          });
        };
        const reading = measured.then((fit) => readEvery({ since, fit }));
        const showAsLeft = async () => {
          const left = await asLeft?.read(await measured, reading);
          if (left !== undefined) await show(left);
        };
        // What it couldn't show is said of the ones there are now.
        showAsLeft().catch(() => undefined);
        await show(await reading);
      } catch {
        isSettled = true;
        if (!gone.signal.aborted) setShown({ is: 'failed' });
      }
    })();
    return () => {
      gone.abort();
    };
  }, [readEvery, asLeft, seenAt, fitAgainst, homeCountry, cameSince]);

  const onReach = useReached(asks);

  // Every job's fit, for the head's count, after the rows on screen have asked for theirs.
  useEffect(() => {
    const gone = new AbortController();
    void asks?.workOut(gone.signal);
    return () => {
      gone.abort();
    };
  }, [asks]);
  // The jobs as they are now, for what's found out of one in a while.
  const asksNow = useRef(asks);
  useEffect(() => {
    asksNow.current = asks;
  }, [asks]);

  const [fit, hadSome] = [now?.fit, all.count > 0];
  const showNew = useCallback(
    async (as?: Pick<ReadAs, 'lastly'>) => {
      const since = asksNow.current?.read.look.feed;
      if (since === undefined) return;
      const before = () => asksNow.current;
      const jobs = await readEvery({ since, fit, before, ...as }).catch(() => undefined);
      if (jobs === undefined) return;
      // The first jobs of all show with their rows and the one that's open, and never as jobs that
      // nothing's found among.
      const [all, opened, first] = await Promise.all([
        jobs.all(),
        openedIn(jobs),
        hadSome ? undefined : askPageNow.current(jobs),
      ]);
      setShown((now) => (now.is === 'shown' ? { ...now, jobs, all, opened, first } : now));
    },
    [readEvery, fit, hadSome],
  );
  // Pressed with the page open, "Jobs" is the page as it opens: the latest, from the top.
  const showLatest = useCallback(() => {
    // A job that's open closes with it, and the list isn't put back where it was.
    before.current = undefined;
    scrollTo(0, 0);
    // Beside the list as it was left, the latest is on its way already, with this visit's own look.
    if (asksNow.current?.read.isAsLeft !== true) void showNew();
  }, [showNew]);
  usePressed('jobs', showLatest);
  // Once it's all been asked for there's nothing more to wait for, whether or not it came.
  const showLast = useCallback(() => {
    void showNew({ lastly: true });
  }, [showNew]);
  const choice = useBoardChoice(jobBoard, asks?.read, search, all.everywhere, showLast);
  const { waitsFor } = choice;
  const holds = choice.holds === true && found > 0 && onPage !== undefined;
  useBoardNews(jobBoard, asks, { isEmpty: among === 0, holds }, showNew);
  // Nothing's said of what a search finds before the jobs it's for are here.
  const awaited = found === 0 && choice.lacks === 'coming';
  // How many more there are in other countries, said once there's no more in theirs.
  const elsewhere = listed?.elsewhere ?? 0;
  // A company called what was typed: whose jobs others are listed with, or whose board is empty.
  const { alone, company } = listed ?? {};
  const role = alone === undefined ? undefined : listed?.search.role;
  const known = useEmptyBoard(jobBoard, role);
  // Offered once there's nothing more to come that could have it, and never where the words find some
  // that the rest of the search leaves out.
  const isLast = elsewhere === 0 && !choice.lacks && (found > 0 || alone === 0);
  const mayBeNew = isLast && known !== undefined && known.company === undefined;
  const typed = mayBeNew && role !== undefined ? companyTyped(role, found) : undefined;
  const { looking, empty, look } = useLookFor(
    { lookFor, allowSite },
    role,
    typed,
    async (added) => {
      await showNew();
      // To the first of them once they're read, so it isn't the ones before that it goes to, and
      // only where they've waited there: another search takes what they pressed off the page.
      if (added === undefined) return;
      const { company, pressed } = added;
      if (document.activeElement !== pressed) return;
      turningTo.current = 1;
      // Their feed may have it by another name than was typed, which wouldn't find its jobs.
      if (role !== undefined && companyAsked(company) !== companyAsked(typed ?? '')) {
        setSearch({ ...search, role: roleAt(role, company) });
      }
    },
  );
  const emptyBoard = known?.company ?? empty;
  // The jobs being kept as it's looked for show with what came of it.
  const isFirst = now !== undefined && all.count === 0 && looking?.is !== 'looking';
  const none = {
    ...{ places: asks?.read.places ?? [], isSearch: isOfSearch, elsewhere },
    ...{ isSaved: inUse !== undefined, company, emptyBoard, looking },
  };
  const isNone = found === 0 && elsewhere === 0;
  const theirs = found > 0 && company?.isMixed === true ? company : undefined;
  const aside = theirs
    ? ofCompany(theirs)
    : isNone
      ? undefined
      : emptyBoard && isEmptyNow(emptyBoard);
  // How many there are is the head's to say until they're all here, and a search's are so far.
  const isSoFar = choice.lacks === 'coming';
  const isAmongAll = waitsFor !== 'jobs' && !isSoFar;
  const countLine = isAmongAll
    ? isOfSearch
      ? `${figure(found)} of ${jobsCount(among)}`
      : jobsCount(among)
    : isOfSearch && found > 0
      ? `${jobsCount(found)}${isSoFar ? ' so far' : ''}`
      : '';
  const pageLine = pages > 1 && isAmongAll ? `Page ${figure(page)} of ${figure(pages)}` : undefined;
  const hasMore = isOfSearch && page === pages && elsewhere > 0;
  const moreLine = hasMore ? elsewhereWords(elsewhere, ' more') : undefined;
  // That it can be looked for comes with the list. The rest follows a press.
  const whereItStands = looking?.is === 'offered' ? undefined : looking?.is;
  const mayLook = found > 0 ? looking : undefined;
  const lookLine =
    mayLook && whereItStands && whereItStands !== 'refused' ? lookWords(mayLook) : undefined;
  const said = useSaidOnceSettled(
    awaited
      ? ''
      : found === 0
        ? [aside, noneFound(none).said].filter(Boolean).join('. ')
        : [countLine, pageLine, aside, moreLine, lookLine].filter(Boolean).join('. '),
    `${String(searchQuery(search))} ${String(asked)} ${whereItStands ?? ''}`,
  );
  useFirstShown(isFirst ? kept : 0, showNew);

  // A job on the board opened: kept, with its posting from its employer's board. Where it's one the
  // feed kept from elsewhere, that one is opened in its place, whether or not it's listed yet.
  const postingOf = useCallback(
    async (job: Job) => {
      const opened = await jobBoard?.open(job);
      if (opened !== undefined && opened.job.id !== job.id) {
        const as: ListedJob = { ...opened.job, ...(isOnBoard(job) && { said: job.said }) };
        await asksNow.current?.become(job.id, as);
        // Unless they've gone elsewhere while its employer's board was asked.
        if (openOf(location.hash) === job.id) openInstead(as.id);
      }
      return opened?.posting;
    },
    [jobBoard],
  );

  const toFirstField = () => {
    bar.current?.querySelector('input')?.focus();
  };

  // The way pressed goes with the search, so the person carries on from its first field.
  const clear = () => {
    setSearch({});
    toFirstField();
  };

  // To the first of them, from the list's top, as on a page turned to. There's always one: neither
  // is offered where it would find none.
  const showInstead = (search: JobSearch) => {
    turningTo.current = 1;
    setSearch(search);
  };
  const showElsewhere = () => {
    showInstead(inEveryCountry(search));
  };
  const showTheirs = ({ name, foundAt }: CompanyNamed) => {
    const its = { ...search, role: `at ${name}` };
    showInstead(foundAt === 'elsewhere' ? inEveryCountry(its) : its);
  };

  /** A job looked for, as kept: in its place in the list. */
  const find = async (job: Job) => {
    const kept = await lookUp(job);
    await asksNow.current?.become(kept.id, kept);
  };

  const loading = (
    <>
      <PageHead title="Jobs" counting band />
      <PageBody reading>
        <Rows waiting="Loading your jobs" />
      </PageBody>
    </>
  );
  if (shown.is === 'loading') return loading;
  if (shown.is === 'failed') {
    return (
      <PageBody plain="Jobs">
        <Trouble page error={ERRORS.jobsUnread} step="jobs" lines={ROW_LINES} />
      </PageBody>
    );
  }
  // A job open beside the list stays open as its pages are turned.
  const pageAddress = (to: number) => jobsAddress(search, { open, order: chosen, page: to });
  /** A job's places are its title's at its company. */
  const placesOf = ({ title, company }: ListedJob) => ({ role: `at ${company.trim()}`, title });
  // With the rest of what the search asks.
  const placesAddress = (job: ListedJob) =>
    jobsAddress({ ...search, ...placesOf(job) }, { open, order: chosen });
  const onPlaces = () => {
    turningTo.current = 1;
  };
  const placesFromPage = (job: ListedJob) =>
    jobsAddress(placesOf(job), { open: beside ? open : undefined, order: chosen });
  const onPlacesFromPage = () => {
    const [first] = onPage ?? [];
    const listed = jobsAddress(search, { open: beside ? open : undefined, order: chosen, page });
    // Where they're the ones listed already no page turns: from the job's own page it's back there.
    if (openJob === undefined || placesFromPage(openJob) !== listed) onPlaces();
    else if (beside && first !== undefined) toFirst(first.job.id);
  };
  const detail = (id: string) => (
    <JobDetail
      key={id}
      job={openJob ?? 'gone'}
      fitOnBoard={openRow?.fit}
      fit={shown.fit}
      reads={reads}
      tailorings={tailorings}
      letters={letters}
      resumeVisit={resumeVisit}
      postings={postings}
      askPosting={jobBoard && postingOf}
      allowEverySite={jobBoard?.allowEverySite}
      theirs={shown.jobs.read.theirs}
      readAt={shown.jobs.read.readAt}
      back={jobsAddress(search, { order: chosen, page })}
      beside={beside}
      arrived={arrived?.job === id ? arrived.how : undefined}
      heading={named}
      find={find}
      queued={inQueue.get(id)}
      sent={sent.get(id)}
      learned={boardRead ? sent.size > 0 : undefined}
      queueing={queueing}
      others={othersOfIt}
      placesAddress={placesFromPage}
      onPlaces={onPlacesFromPage}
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
  if (all.everywhere === 0 && choice.lacks === 'coming') {
    return (
      <>
        <JobsHead
          all={all}
          coming={choice.soFar}
          isCounting
          resumeVisit={resumeVisit}
          countries={choice.countries}
        />
        <PageBody reading>
          <Rows waiting="Loading your jobs" />
        </PageBody>
      </>
    );
  }
  if (all.everywhere === 0) {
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
          <GlideScope className={styles['feed']} ready of={[choice.line === undefined]}>
            {choice.line}
            <EmptyFeed employers={employers} />
            <Toasts />
          </GlideScope>
        </PageBody>
      </>
    );
  }
  if (listed === undefined) return loading;
  return (
    <>
      <JobsHead
        all={all}
        fit={shown.fit}
        tally={tally}
        coming={choice.soFar}
        isCounting={waitsFor !== undefined}
        isByFit={byFit}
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
          onReach={onReach}
        />
      </JobsHead>
      <PageBody>
        {/* What a search changes moves, the list as one with what's in it (DESIGN 5.4, "The jobs
            list moves with its search"). */}
        <GlideScope
          className={styles['feed']}
          ready={onPage !== undefined}
          of={[
            ...listedAs,
            beside,
            searching,
            inQueue,
            choice.line === undefined,
            aside,
            looking?.is,
          ]}
        >
          {choice.line}
          {/* The filters, then a line of the list's own: how many it has, what to do with a search,
              and the order it's in (DESIGN 7, "Filters for moving and starting out"). */}
          <div ref={over} className={styles['overList']}>
            <JobFilters
              search={search}
              all={all}
              home={shown.country}
              speaks={shown.fit?.speaks}
              onChange={setSearch}
              onReach={onReach}
              onTitleGone={toFirstField}
            />
            <div className={styles['countLine']}>
              <div className={styles['counted']}>
                {countLine !== '' && <p className={styles['count']}>{countLine}</p>}
                {pageLine !== undefined && <p className={styles['onPage']}>{DOT + pageLine}</p>}
              </div>
              <VisuallyHidden role="status">{said}</VisuallyHidden>
              {searching && (
                <div className={styles['searched']} data-glide>
                  {/* With nothing found, the state's own "Clear search" is the way. */}
                  {found > 0 && (
                    <Button variant="link" onPress={clear}>
                      Clear search
                    </Button>
                  )}
                  {inUse === undefined && (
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
                </div>
              )}
              {shown.fit !== undefined && order !== undefined && (
                <div className={styles['order']}>
                  <OrderPill order={order} onChange={setOrder} />
                </div>
              )}
            </div>
            {aside !== undefined && (
              <OfCompany
                says={aside}
                onShow={
                  theirs?.foundAt &&
                  (() => {
                    showTheirs(theirs);
                  })
                }
              />
            )}
          </div>
          {/* One element open or not, so the list stays as it is when a job opens beside it. */}
          <div className={beside ? styles['beside'] : undefined} data-glide>
            {awaited ? (
              <Rows waiting="Loading your jobs" />
            ) : found === 0 && !searching && choice.lacks === 'failed' ? (
              // Why there are none is said over the list.
              <div />
            ) : found === 0 ? (
              <div data-glide>
                <NoneFound
                  of={none}
                  search={search}
                  onSearch={showInstead}
                  onClear={clear}
                  onLook={look}
                />
              </div>
            ) : onPage === undefined ? (
              <Rows
                waiting={order === 'fit' ? 'Putting the best fits first' : 'Working out each fit'}
              />
            ) : (
              <div>
                <FeedList
                  rows={onPage}
                  before={from}
                  count={rowCount}
                  theirs={shown.jobs.read.theirs}
                  foundOn={listed.search.foundOn}
                  readAt={shown.jobs.read.readAt}
                  best={listed.best}
                  why={listed.why}
                  fitColumn={fitColumn}
                  addressOf={addressOf}
                  placesAddress={placesAddress}
                  onPlaces={onPlaces}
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
                  count={rowCount}
                  found={found}
                  addressOf={pageAddress}
                  onTurn={(to) => {
                    turningTo.current = to;
                  }}
                />
                {hasMore && <MoreElsewhere count={elsewhere} onShow={showElsewhere} />}
                {mayLook && <LookForThem looking={mayLook} onLook={look} />}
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
