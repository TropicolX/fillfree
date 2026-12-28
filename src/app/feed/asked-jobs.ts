import {
  type AllOf,
  type JobList,
  type KeptRead,
  type LastLook,
  type ListFits,
  type ListOf,
  listsOver,
  type PageAsked,
  type PageOf,
  type RowOf,
} from '../../job-board/job-list';
import { isOnBoard, type ListedJob } from '../../job-board/listed';
import { type BoardTable, openTable, tableOf } from '../../job-board/table';
import { type Has, keptBeside, placesOf } from '../../job-board/table-kept';
import type { FitPoint, JobFit } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import { readAhead, type JobSearch } from '../../jobs/search';
import type { FitScores } from './fit-scores';
import type { EveryJob } from './job-board';

/*
 * What the Jobs page asks of the jobs there are (DESIGN 7, "Every job there is"): never all of them,
 * only the page of the list it draws, how many there are of what, and one by its address. Each answer
 * comes in a while, so the page draws what it has until then, and the jobs can be anywhere.
 */

/** What's known of the jobs as they were read, but them. */
export interface ReadOf extends Omit<EveryJob, 'jobs' | 'seenAt'> {
  /** The person's last look before this one, at each of what they come from. */
  look: LastLook;
  /** When they were read, which "Posted" counts back from. */
  readAt: number;
}

/** A page of the list, and why the best of those found fits, the strongest point first. */
export interface AskedPage extends PageOf {
  why?: readonly FitPoint[];
}

/** A job by its address, and its fit as the board has it, where it's there. */
export interface AskedJob extends RowOf {
  fit?: JobFit;
}

/** The jobs as they were read at one moment, which stay the same but for what's found out of them. */
export interface AskedJobs {
  read: ReadOf;
  /** Told as something would be answered otherwise than before, and how many times it has been. */
  subscribe: (listener: () => void) => () => void;
  version: () => number;
  all: () => Promise<AllOf>;
  page: (asked: Omit<PageAsked, 'now'>) => Promise<AskedPage>;
  /** How many jobs each search finds that came since they last looked. */
  freshFor: (searches: readonly JobSearch[]) => Promise<number[]>;
  /** The job at an address, listed or not. */
  jobAt: (address: string) => Promise<AskedJob | undefined>;
  /** The newest few of the other jobs at a job's company, and how many there are. */
  atCompanyOf: (
    job: Pick<Job, 'id' | 'company'>,
    few: number,
  ) => Promise<{ jobs: Job[]; count: number }>;
  /** Works out every job's fit, and whatever else is asked of them all, until it's no longer wanted. */
  workOut: (gone: AbortSignal) => Promise<void>;
  /** Has a job, by its id before, be another in its place: as it's kept, or with more known of it. */
  become: (id: string, job: ListedJob) => Promise<void>;
  /** Whether the list has an order by fit, by the fits of every job or of those that are known. */
  hasOrder: () => boolean;
  /** How many jobs there are now on the board that aren't among these. */
  newBeside: () => Promise<number>;
}

/** The board's jobs in their table, listed beside the ones read into the page. */
export interface TableHere extends Has {
  table: BoardTable;
  /** Makes lists over it (`listsOver`). */
  lists: (of: ListOf) => JobList;
  /** The fit of each of its jobs, where there's a profile to measure against. */
  fits?: Pick<ListFits, 'table' | 'lacks'> | undefined;
  /** The fit of one of them, by its place in the table, with what fits and what doesn't. */
  fitAt?: ((at: number) => JobFit | undefined) | undefined;
}

const NO_JOBS = openTable(tableOf([]));
/** No table, where every job there is has been read into the page. */
const NO_TABLE: TableHere = { table: NO_JOBS, lists: listsOver(NO_JOBS), isWhole: false };
const NO_FITS: Pick<ListFits, 'table' | 'lacks'> = {
  table: new Uint8Array(),
  lacks: () => undefined,
};

/** What the jobs were read with. */
interface ReadWith extends Pick<ReadOf, 'look' | 'readAt'> {
  /** Each one's fit, where there's a profile to measure against. */
  scores?: FitScores | undefined;
  over?: TableHere | undefined;
  newBeside?: ((listed: readonly Job[]) => Promise<number>) | undefined;
}

/** Jobs read into the page, asked there. */
export class JobsHere implements AskedJobs {
  readonly read: ReadOf;
  private jobs: ListedJob[];
  private list;
  /** The ones the list is of. */
  private inList: ListedJob[] = [];
  /** Where in the table each of the kept ones it has is, by their ids. */
  private places: ReadonlyMap<string, number> = new Map();
  private isWorkedOut = false;
  /** Those that have their place best fit first while others' fits come in: none where none has yet. */
  private inOrder: Set<string> | undefined;
  private readonly listeners = new Set<() => void>();
  private times = 0;
  /** The last page's rows whose fits aren't in, by id. */
  private awaited: readonly string[] = [];

  constructor(
    { jobs, seenAt: _, ...read }: EveryJob,
    private readonly at: ReadWith,
    /**
     * The ones they take the place of, with the same `scores`: where those have an order by fit, the
     * list goes on in it, without the new ones, until every one of these has its fit.
     */
    before?: Pick<AskedJobs, 'hasOrder'>,
  ) {
    this.read = { ...read, look: at.look, readAt: at.readAt };
    this.jobs = jobs;
    if (before?.hasOrder() === true) {
      this.inOrder = new Set(jobs.map(({ id }) => id).filter((id) => at.scores?.readOf(id)));
    }
    this.list = this.listed();
  }

  /** The jobs as a list, with their fits once it has an order by them. */
  private listed() {
    const { look, scores, over = NO_TABLE } = this.at;
    this.inList = this.jobs;
    // The board's come a shelf at a time, and the best of the first are worth showing before the last.
    const { lacksFits, hasFits } = this.read;
    this.isWorkedOut =
      scores?.tally(this.jobs) !== undefined && (lacksFits !== true || hasFits === true);
    if (this.isWorkedOut) this.inOrder = new Set(this.jobs.map(({ id }) => id));
    const { table, there, fits = NO_FITS } = over;
    const beside = keptBeside(table, this.jobs, over);
    this.places = beside.places;
    /** What its own posting says, else what the board does. */
    const readOf = (id: string): KeptRead | undefined => {
      const read = scores?.readOf(id);
      const at = beside.places.get(id);
      const score = at === undefined ? -1 : (fits.table[at] ?? 0) - 1;
      if (read?.score !== undefined || at === undefined || score < 0) return read;
      const asksFor = fits.lacks(table.jobAt(at)?.languages ?? []);
      return { score, ...(asksFor !== undefined && { asksFor }) };
    };
    return over.lists({
      ...{ kept: beside.kept, away: beside.away, same: beside.same, unlisted: beside.unlisted },
      ...{ there, look },
      ...(scores && { fits: { ...fits, kept: { get: readOf }, known: this.inOrder } }),
    });
  }

  private tell() {
    this.times += 1;
    for (const listener of this.listeners) listener();
  }

  private changed() {
    this.list = this.listed();
    this.tell();
  }

  async workOut(gone: AbortSignal): Promise<void> {
    const { scores } = this.at;
    if (scores !== undefined) {
      const leave = scores.subscribe(() => {
        this.cameIn(scores);
      });
      gone.addEventListener('abort', leave);
      await scores.askAll(this.jobs, gone);
      // The last of them can have come in for a page asked before this, with nobody told.
      if (!gone.aborted && !this.isWorkedOut) this.cameIn(scores);
    }
    await readAhead(this.jobs, gone);
  }

  /** Some fits have come in: the list is told once they all have, or the ones of the page shown. */
  private cameIn(scores: FitScores) {
    if (scores.tally(this.jobs) !== undefined) {
      this.changed();
    } else if (this.awaited.length > 0 && this.awaited.every((id) => scores.readOf(id))) {
      this.awaited = [];
      this.tell();
    }
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  readonly version = () => this.times;

  all(): Promise<AllOf> {
    const { tally, ...all } = this.list.all();
    // That none fits well isn't known until every one has its fit.
    const isKnown = tally !== undefined && (tally.strong > 0 || this.read.lacksFits !== true);
    return Promise.resolve({ ...all, ...(isKnown && { tally }) });
  }

  page(asked: Omit<PageAsked, 'now'>): Promise<AskedPage> {
    const { readAt, scores } = this.at;
    const page = this.list.page({ ...asked, now: readAt });
    if (scores !== undefined) this.askFirst(page.rows ?? [], scores);
    if (page.best === undefined) return Promise.resolve(page);
    const best = this.list.jobAt(page.best)?.job;
    // What its own posting says, else what the board does.
    const why = scores?.readOf(page.best)?.why ?? this.fitOnBoard(best)?.fits;
    return Promise.resolve({ ...page, ...(why && { why }) });
  }

  /** A job's fit as the board has it, where it's there. */
  private fitOnBoard(job: ListedJob | undefined): JobFit | undefined {
    const { table, fitAt } = this.at.over ?? NO_TABLE;
    if (job === undefined || fitAt === undefined) return undefined;
    const at = this.places.get(job.id) ?? placesOf(table, job.listed).values().next().value;
    return at === undefined ? undefined : fitAt(at);
  }

  /** Has the fits of a page's rows that aren't known yet worked out before the others. */
  private askFirst(rows: readonly RowOf[], scores: FitScores) {
    // The table's own are known already.
    const read = rows.filter(({ job }) => this.at.over === undefined || !isOnBoard(job));
    const without = read.map(({ job }) => job).filter(({ id }) => !scores.readOf(id));
    this.awaited = without.map(({ id }) => id);
    void scores.ask(without);
  }

  freshFor(searches: readonly JobSearch[]) {
    return Promise.resolve(searches.map((each) => this.list.freshFor(each, this.at.readAt)));
  }

  jobAt(address: string): Promise<AskedJob | undefined> {
    const row = this.list.jobAt(address);
    const fit = this.fitOnBoard(row?.job);
    return Promise.resolve(row && { ...row, ...(fit && { fit }) });
  }

  atCompanyOf(job: Pick<Job, 'id' | 'company'>, few: number) {
    return Promise.resolve(this.list.atCompanyOf(job, few));
  }

  async become(id: string, job: ListedJob): Promise<void> {
    const isRead = (its: string) => this.jobs.some((each) => each.id === its);
    // Each of the board's own has a place, by the table's fit.
    const hasPlace = !isRead(id) || this.inOrder?.has(id) === true;
    if (isRead(id) || isRead(job.id)) {
      // One joined to a job they've kept is that one, which can be listed itself.
      const isBoth = id !== job.id && isRead(job.id);
      const rest = isBoth ? this.jobs.filter((each) => each.id !== id) : this.jobs;
      this.jobs = rest.map((each) => (each.id === id || each.id === job.id ? job : each));
    } else if (placesOf((this.at.over ?? NO_TABLE).table, job.listed).size > 0) {
      // One that was the board's alone until now.
      this.jobs = [...this.jobs, job];
    }
    // With its fit, or the others would lose their order while there's one without: listed as that
    // comes in, where it's a new one.
    await this.at.scores?.ask([job]);
    // In the place it had, where that's as another.
    if (hasPlace) this.inOrder?.add(job.id);
    if (this.inList !== this.jobs) this.changed();
  }

  // None among no jobs: the first that come have nothing to go on in the order of.
  hasOrder = () => this.inOrder !== undefined && this.list.all().count > 0;

  newBeside() {
    return this.at.newBeside?.(this.jobs) ?? Promise.resolve(0);
  }
}
