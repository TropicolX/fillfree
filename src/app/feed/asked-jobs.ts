import {
  type AllOf,
  type LastLook,
  listsOver,
  type PageAsked,
  type PageOf,
  type RowOf,
} from '../../job-board/job-list';
import type { ListedJob } from '../../job-board/listed';
import { openTable, tableOf } from '../../job-board/table';
import type { FitPoint } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import { readAhead, type JobSearch } from '../../jobs/search';
import type { FitScores } from './fit-scores';
import type { EveryJob, JobBoard } from './job-board';

/*
 * What the Jobs page asks of the jobs there are (DESIGN 7, "Every job there is"): never all of them,
 * only the page of the list it draws, how many there are of what, and one by its address. Each answer
 * comes in a while, so the page draws what it has until then, and the jobs can be anywhere.
 */

/** What's known of the jobs as they were read, but them. */
export type ReadOf = Omit<EveryJob, 'jobs' | 'unlisted'>;

/** A page of the list, and why the best of those found fits, the strongest point first. */
export interface AskedPage extends PageOf {
  why?: readonly FitPoint[];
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
  jobAt: (address: string) => Promise<RowOf | undefined>;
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

/** Lists over no table, of the jobs that are given alone. */
const listOf = listsOver(openTable(tableOf([])));
const NO_TABLE = new Uint8Array();

/** What the jobs were read with. */
interface ReadWith {
  look: LastLook;
  /** When they were read, which "Posted" counts back from. */
  readAt: number;
  /** Each one's fit, where there's a profile to measure against. */
  scores?: FitScores | undefined;
  board?: Pick<JobBoard, 'newBeside'> | undefined;
}

/** Jobs read into the page, asked there. */
export class JobsHere implements AskedJobs {
  readonly read: ReadOf;
  private jobs: ListedJob[];
  private list;
  /** The ones the list is of. */
  private inList: ListedJob[] = [];
  private isWorkedOut = false;
  /** Those that have their place best fit first while others' fits come in: none where none has yet. */
  private inOrder: Set<string> | undefined;
  private readonly unlisted: readonly Job[];
  private readonly listeners = new Set<() => void>();
  private times = 0;
  /** The last page's rows whose fits aren't in, by id. */
  private awaited: readonly string[] = [];

  constructor(
    { jobs, unlisted, ...read }: EveryJob,
    private readonly at: ReadWith,
    /**
     * The ones they take the place of, with the same `scores`: where those have an order by fit, the
     * list goes on in it, without the new ones, until every one of these has its fit.
     */
    before?: Pick<AskedJobs, 'hasOrder'>,
  ) {
    this.read = read;
    this.jobs = jobs;
    this.unlisted = unlisted;
    if (before?.hasOrder() === true) {
      this.inOrder = new Set(jobs.map(({ id }) => id).filter((id) => at.scores?.readOf(id)));
    }
    this.list = this.listed();
  }

  /** The jobs as a list, with their fits once it has an order by them. */
  private listed() {
    const { look, scores } = this.at;
    this.inList = this.jobs;
    this.isWorkedOut = scores?.tally(this.jobs) !== undefined;
    if (this.isWorkedOut) this.inOrder = new Set(this.jobs.map(({ id }) => id));
    const { inOrder } = this;
    return listOf({
      ...{ kept: this.jobs, same: new Set(), unlisted: this.unlisted, look },
      ...(scores &&
        inOrder && {
          fits: {
            kept: new Map([...inOrder].map((id) => [id, scores.readOf(id) ?? {}])),
            table: NO_TABLE,
            lacks: () => undefined,
          },
        }),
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

  all = () => Promise.resolve(this.list.all());

  page(asked: Omit<PageAsked, 'now'>): Promise<AskedPage> {
    const { readAt, scores } = this.at;
    const page = this.list.page({ ...asked, now: readAt });
    const why = page.best === undefined ? undefined : scores?.readOf(page.best)?.why;
    const isShort = scores !== undefined && page.rows !== undefined && !this.isWorkedOut;
    return Promise.resolve({
      ...page,
      ...(isShort && { rows: this.withFits(page.rows ?? [], scores) }),
      ...(why && { why }),
    });
  }

  /** A page's rows with the fits known so far, and has the rest of them worked out before the others. */
  private withFits(rows: readonly RowOf[], scores: FitScores): RowOf[] {
    const without = rows.map(({ job }) => job).filter(({ id }) => !scores.readOf(id));
    this.awaited = without.map(({ id }) => id);
    void scores.ask(without);
    return rows.map((row) => {
      const { score, asksFor } = scores.readOf(row.job.id) ?? {};
      return {
        ...row,
        ...(score !== undefined && { score }),
        ...(asksFor !== undefined && { asksFor }),
      };
    });
  }

  freshFor(searches: readonly JobSearch[]) {
    return Promise.resolve(searches.map((each) => this.list.freshFor(each, this.at.readAt)));
  }

  jobAt(address: string) {
    return Promise.resolve(this.list.jobAt(address));
  }

  atCompanyOf(job: Pick<Job, 'id' | 'company'>, few: number) {
    return Promise.resolve(this.list.atCompanyOf(job, few));
  }

  async become(id: string, job: ListedJob): Promise<void> {
    // One joined to a job they've kept is that one, which can be listed itself.
    const isListed = id !== job.id && this.jobs.some((each) => each.id === job.id);
    const rest = isListed ? this.jobs.filter((each) => each.id !== id) : this.jobs;
    this.jobs = rest.map((each) => (each.id === id || each.id === job.id ? job : each));
    // With its fit, or the others would lose their order while there's one without: listed as that
    // comes in, where it's a new one.
    await this.at.scores?.ask([job]);
    // In the place it had, where that's as another.
    if (this.inOrder?.has(id) === true) this.inOrder.add(job.id);
    if (this.inList !== this.jobs) this.changed();
  }

  // None among no jobs: the first that come have nothing to go on in the order of.
  hasOrder = () => this.inOrder !== undefined && this.jobs.length > 0;

  newBeside() {
    return this.at.board?.newBeside(this.jobs) ?? Promise.resolve(0);
  }
}
