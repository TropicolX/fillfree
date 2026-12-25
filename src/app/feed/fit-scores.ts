import type { BankRepository } from '../../bank/repository';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import { asksOf, type PostingAsks } from '../../jobs/fit/asks';
import { fitter, STRONG_FIT, type FitPoint, type JobFit } from '../../jobs/fit/fit';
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
}

/** Each job's posting as kept, by the jobs' ids, in their order: none where it has none. */
export type PostingsOf = (ids: readonly string[]) => Promise<readonly (KeptPosting | undefined)[]>;

/**
 * The fit against the profile in use and what they said they want next, as of `now`: none where
 * there's no profile in use, or it has nothing to measure.
 */
export async function fitInUse(
  stores: Pick<AnswerSources, 'settings'> & {
    profiles: Pick<ProfilesRepository, 'get' | 'count'>;
    bank: Pick<BankRepository, 'nextRoleFor'>;
  },
  now: Date,
): Promise<FitInUse | undefined> {
  const profile = await profileInUse(stores);
  if (profile === undefined) return undefined;
  const [wants, kept] = await Promise.all([
    stores.bank.nextRoleFor(profile.id).then(
      (next) => next?.words,
      () => undefined,
    ),
    stores.profiles.count().catch(() => 1),
  ]);
  const of = fitter({ profile, ...(wants !== undefined && wants !== '' && { wants }), now });
  return of && { of, ...(kept > 1 && { named: profile.name }) };
}

/** How many jobs `askAll` works out at a time: the rows asked for meanwhile wait at most that. */
const AT_A_TIME = 100;

/** Of some jobs, how many have a fit score, and how many of those fit well (`STRONG_FIT`). */
export interface Tally {
  scored: number;
  strong: number;
}

/**
 * The fit score of each job the list draws, against the profile in use, worked out as its row is
 * first drawn, from its kept posting: the rows' postings read in one go, and each job worked out
 * once a look, as the list is read once a look. A job with no posting, or one that gives too
 * little to measure, has none; so does every job of a look whose postings couldn't be read.
 */
export class FitScores {
  /** Each job asked for, by its id: its score, or null where it has none or isn't in yet. */
  private readonly scores = new Map<string, number | null>();
  /** What fits of each job that fits well, for the one drawn as the best to say why. */
  private readonly why = new Map<string, readonly FitPoint[]>();
  /** The jobs asked for whose postings are still being read. */
  private readonly pending = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private seenCount = 0;

  constructor(
    private readonly fit: FitOf,
    private readonly postingsOf: PostingsOf,
  ) {}

  /** Works out the fit of each of these jobs not asked for before, and says so once they're in. */
  async ask(jobs: readonly Job[]): Promise<void> {
    const wanted = jobs.filter(({ id }) => !this.scores.has(id));
    if (wanted.length === 0) return;
    // Asked once: a row drawn again while its posting is read doesn't read it twice.
    for (const { id } of wanted) {
      this.scores.set(id, null);
      this.pending.add(id);
    }
    const postings = await this.postingsOf(wanted.map(({ id }) => id)).catch(() => []);
    wanted.forEach((job, at) => {
      // One posting that can't be measured leaves that job without a score, not the rest, nor
      // the page's count waiting on it.
      try {
        const parts = postings[at]?.parts ?? [];
        const asks = parts.length === 0 ? undefined : asksOf(job, parts);
        const fit = asks === undefined ? undefined : this.fit(asks);
        if (fit !== undefined) {
          this.scores.set(job.id, fit.score);
          if (fit.score >= STRONG_FIT) this.why.set(job.id, fit.fits);
        }
      } catch (error) {
        logger.warn('Jobs: a job’s fit wasn’t worked out', error);
      }
      this.pending.delete(job.id);
    });
    this.seenCount += 1;
    for (const listener of this.listeners) listener();
  }

  /**
   * Works out the fit of every one of these jobs, in their order, `AT_A_TIME` at a time, so the
   * rows on screen, asked for first, aren't kept waiting behind the rest. Stops once `signal` is.
   */
  async askAll(jobs: readonly Job[], signal?: AbortSignal): Promise<void> {
    for (let at = 0; at < jobs.length && signal?.aborted !== true; at += AT_A_TIME) {
      await this.ask(jobs.slice(at, at + AT_A_TIME));
    }
  }

  /** Of these jobs, how many have a score, and how many fit well: none until every one is in. */
  tally(jobs: readonly Job[]): Tally | undefined {
    let scored = 0;
    let strong = 0;
    for (const { id } of jobs) {
      if (!this.scores.has(id) || this.pending.has(id)) return undefined;
      const score = this.scores.get(id) ?? undefined;
      if (score === undefined) continue;
      scored += 1;
      if (score >= STRONG_FIT) strong += 1;
    }
    return { scored, strong };
  }

  /** A job's fit score, where it has one worked out. */
  of(id: string): number | undefined {
    return this.scores.get(id) ?? undefined;
  }

  /** What fits of a job that fits well, the strongest first: none for one that doesn't. */
  whyOf(id: string): readonly FitPoint[] {
    return this.why.get(id) ?? [];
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
