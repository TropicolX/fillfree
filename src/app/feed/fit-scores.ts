import type { BankRepository } from '../../bank/repository';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import { isOnBoard } from '../../job-board/listed';
import { asksOf, type PostingAsks } from '../../jobs/fit/asks';
import { fitter, languagesOf, STRONG_FIT, type FitPoint, type JobFit } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { logger } from '../../lib/logger';
import { profileInUse, type AnswerSources } from '../answers';

/** A job's fit from what its posting asks, against the profile in use (`fitter`). */
export type FitOf = (asks: PostingAsks) => JobFit | undefined;

/** The fit against the profile in use, and which profile that is. */
export interface FitInUse {
  of: FitOf;
  /** The profile's name, where more than one is kept, so it says which; else none. */
  named?: string | undefined;
  /** The languages the profile says they could work in. */
  speaks?: readonly string[];
}

/** Each job's posting as kept, by the jobs' ids, in their order: none where it has none. */
export type PostingsOf = (ids: readonly string[]) => Promise<readonly (KeptPosting | undefined)[]>;

/** What a fit is worked out from, as kept. */
type FitStores = Pick<AnswerSources, 'settings'> & {
  profiles: Pick<ProfilesRepository, 'get' | 'count'>;
  bank: Pick<BankRepository, 'nextRoleFor'>;
};

/**
 * Gives the fit against the profile in use and what they said they want next, as of `now`: none
 * where there's no profile in use, or it has nothing to measure. While they're the same, and the day
 * is, its `of` is the one given before, which is how the fits worked out by it are known to still be
 * right (`BoardFits`).
 */
export function fitKeeper(stores: FitStores): (now: Date) => Promise<FitInUse | undefined> {
  let last: { from: string; of: FitOf | undefined; speaks: readonly string[] } | undefined;
  return async (now) => {
    const profile = await profileInUse(stores);
    if (profile === undefined) return undefined;
    const [wants, kept] = await Promise.all([
      stores.bank.nextRoleFor(profile.id).then(
        (next) => next?.words,
        () => undefined,
      ),
      stores.profiles.count().catch(() => 1),
    ]);
    const from = JSON.stringify([profile, wants, now.toDateString()]);
    if (last?.from !== from) {
      const said = wants !== undefined && wants !== '';
      const speaks = [...languagesOf(profile)];
      last = { from, of: fitter({ profile, ...(said && { wants }), now }), speaks };
    }
    const { of, speaks } = last;
    return of && { of, ...(kept > 1 && { named: profile.name }), speaks };
  };
}

/** The same, once. */
export const fitInUse = (stores: FitStores, now: Date): Promise<FitInUse | undefined> =>
  fitKeeper(stores)(now);

/** What a job on the board asks, as its file has it: none where its file doesn't say. */
export type BoardAsks = (job: Job) => PostingAsks | undefined;

/** A job's fit as the list has it: its score, where it has one, and what fits where it fits well. */
export interface Scored {
  score?: number;
  /** For the one drawn as the best to say why. */
  why?: readonly FitPoint[];
  /** The first language it asks for that isn't theirs. */
  asksFor?: string;
  /** The languages its posting asks for but English, where it asks for any. */
  languages?: readonly string[];
}

/** The board's part of a list's fit scores. */
export interface BoardFits {
  asks: BoardAsks;
  /**
   * The fits worked out by `fit` before from what the board says, by what the jobs are listed as
   * (`listedAs`), and where the next are kept: for as long as the board's files are the same.
   */
  worked: (fit: FitOf) => Map<string, Scored>;
}

/**
 * Every listing a job is kept as, which is what the board's part of it goes by: one kept has more
 * once it's joined to a job on the board.
 */
const listedAs = ({ listed }: Job): string => listed.join('\n');

/** How many jobs `askAll` works out at a time: the rows asked for meanwhile wait at most that. */
const AT_A_TIME = 100;

/** How long `askAll` works before it lets the page draw, in milliseconds. */
const A_WHILE = 12;
/** How often it says how far it is, as each time the page draws again. */
const SAY_EVERY = 200;

/** Of some jobs, how many have a fit score, and how many of those fit well (`STRONG_FIT`). */
export interface Tally {
  scored: number;
  strong: number;
}

/**
 * The fit score of each job the list draws, against the profile in use, worked out as its row is
 * first drawn, from its kept posting: the rows' postings read in one go, and each job worked out
 * once a look, as the list is read once a look, and again only where it's kept as more listings
 * than it was. A job on the board has no posting here, and what it
 * asks comes from its file. A job with no posting, or one that gives too little to measure, has
 * none; so does every job of a look whose postings couldn't be read.
 */
export class FitScores {
  /** Each job worked out, by its id: with no score where it has none. */
  private readonly scores = new Map<string, Scored>();
  /** What each was listed as when it was last asked for. */
  private readonly askedAs = new Map<string, string>();
  /** The jobs asked for whose postings are still being read. */
  private readonly pending = new Set<string>();
  /** The last tally, kept until more fits are in: the page asks for it each time it's drawn. */
  private counted: { jobs: readonly Job[]; tally: Tally | undefined } | undefined;
  private readonly listeners = new Set<() => void>();
  private seenCount = 0;

  constructor(
    private readonly fit: FitOf,
    private readonly postingsOf: PostingsOf,
    private readonly board?: BoardFits,
  ) {}

  /** Works out the fit of each of these jobs not asked for before as it's listed, and says so once they're in. */
  async ask(jobs: readonly Job[]): Promise<void> {
    if (await this.workOut(jobs)) this.say();
  }

  /** Works out the fit of each of these jobs not asked for before as it's listed: whether there were any. */
  private async workOut(jobs: readonly Job[]): Promise<boolean> {
    const wanted = jobs.filter((job) => this.askedAs.get(job.id) !== listedAs(job));
    if (wanted.length === 0) return false;
    // Asked once: a row drawn again while its posting is read doesn't read it twice.
    for (const job of wanted) {
      this.askedAs.set(job.id, listedAs(job));
      this.pending.add(job.id);
    }
    const kept = wanted.filter((job) => !isOnBoard(job)).map(({ id }) => id);
    const read = kept.length === 0 ? [] : await this.postingsOf(kept).catch(() => []);
    const postings = new Map(kept.map((id, at) => [id, read[at]]));
    const worked = this.board?.worked(this.fit);
    for (const job of wanted) {
      const as = listedAs(job);
      // Asked again meanwhile, as what it's kept as now: that has the later word.
      if (this.askedAs.get(job.id) !== as) continue;
      const parts = postings.get(job.id)?.parts ?? [];
      const asks = () => (parts.length === 0 ? this.board?.asks(job) : asksOf(job, parts));
      // One with a posting here is worked out from that, which can change without the files.
      const inFile = parts.length === 0 ? worked : undefined;
      const scored = inFile?.get(as) ?? this.scoredBy(asks);
      this.scores.set(job.id, scored);
      inFile?.set(as, scored);
      this.pending.delete(job.id);
    }
    this.counted = undefined;
    return true;
  }

  /**
   * A job's score, from what it asks. One that can't be measured leaves that job without one, not
   * the rest, nor the page's count waiting on it.
   */
  private scoredBy(asksOfIt: () => PostingAsks | undefined): Scored {
    try {
      const asks = asksOfIt();
      const fit = asks && this.fit(asks);
      if (fit === undefined) return {};
      const [first] = fit.gaps;
      return {
        score: fit.score,
        ...(fit.score >= STRONG_FIT && { why: fit.fits }),
        ...(first?.kind === 'language' && { asksFor: first.language }),
        ...(asks !== undefined && asks.languages.length > 0 && { languages: asks.languages }),
      };
    } catch (error) {
      logger.warn('Jobs: a job’s fit wasn’t worked out', error);
      return {};
    }
  }

  private say(): void {
    this.seenCount += 1;
    for (const listener of this.listeners) listener();
  }

  /**
   * Works out the fit of every one of these jobs, in their order, `AT_A_TIME` at a time, so the
   * rows on screen, asked for first, aren't kept waiting behind the rest. Stops once `signal` is.
   */
  async askAll(jobs: readonly Job[], signal?: AbortSignal): Promise<void> {
    let drawn = performance.now();
    let said = drawn;
    let unsaid = false;
    for (let at = 0; at < jobs.length && signal?.aborted !== true; at += AT_A_TIME) {
      if (await this.workOut(jobs.slice(at, at + AT_A_TIME))) unsaid = true;
      const now = performance.now();
      if (now - drawn < A_WHILE) continue;
      if (unsaid && now - said >= SAY_EVERY) {
        this.say();
        said = now;
        unsaid = false;
      }
      // Reading postings lets the page draw. The board's jobs have none to read, so it's let here.
      await new Promise((resolve) => setTimeout(resolve));
      drawn = performance.now();
    }
    if (unsaid) this.say();
  }

  /** Of these jobs, how many have a score, and how many fit well: none until every one is in. */
  tally(jobs: readonly Job[]): Tally | undefined {
    if (this.counted?.jobs !== jobs) this.counted = { jobs, tally: this.count(jobs) };
    return this.counted.tally;
  }

  private count(jobs: readonly Job[]): Tally | undefined {
    let scored = 0;
    let strong = 0;
    for (const { id } of jobs) {
      if (!this.askedAs.has(id) || this.pending.has(id)) return undefined;
      const score = this.of(id);
      if (score === undefined) continue;
      scored += 1;
      if (score >= STRONG_FIT) strong += 1;
    }
    return { scored, strong };
  }

  /** A job's fit score, where it has one worked out. */
  of(id: string): number | undefined {
    return this.scores.get(id)?.score;
  }

  /** What fits of a job that fits well, the strongest first: none for one that doesn't. */
  whyOf(id: string): readonly FitPoint[] {
    return this.scores.get(id)?.why ?? [];
  }

  /** The first language a job asks for that isn't theirs, once its fit is worked out. */
  asksFor(id: string): string | undefined {
    return this.scores.get(id)?.asksFor;
  }

  /** The languages a job's posting asks for but English, once its fit is worked out. */
  languagesOf(id: string): readonly string[] | undefined {
    return this.scores.get(id)?.languages;
  }

  /** For `useSyncExternalStore`: told each time more scores are in. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** For `useSyncExternalStore`: how many times scores have come in, so a row draws again. */
  readonly version = (): number => this.seenCount;
}
