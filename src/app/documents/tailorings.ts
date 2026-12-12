import { ProviderError } from '../../ai/errors';
import {
  offerFor,
  OfferChanged,
  offerOrWhy,
  sameOffer,
  type Offer,
  type OfferFrom,
} from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import type { Task } from '../../ai/run-task';
import type { BankEntry } from '../../bank/entry';
import { readKey } from '../../jobs/fit/kept-reads';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { type Change, startsOn } from '../../tailoring/changes';
import { KeptTailoring, type KeptTailorings, type ToKeep } from '../../tailoring/kept-tailorings';
import {
  type ModelTailoring,
  tailor,
  TAILOR_OUTPUT_TOKENS,
  type TailorOf,
  tailorRequest,
} from '../../tailoring/tailor';

/*
 * A resume tailored to a job, for the Documents page: code's order at once, kept with the job and
 * the profile; what asking their AI would be, said before anything is sent; and at their press,
 * their AI's lines, checked and kept with the order, each change's switch as it starts or as they
 * left it. A request carries on when they leave the page, and one asked again while it runs is
 * the same request.
 */

/** A job's tailoring for a profile, as the Documents page shows it. */
export interface TailoringHere {
  /** The tailoring as kept, with its switches. */
  tailoring: KeptTailoring;
  /** What asking their AI would be, where it hasn't been asked and an AI of theirs can. */
  offer?: Offer;
  /** Why none of their AIs can be asked now, where it hasn't been asked. */
  why?: NoRoute;
  /** Whether one kept before was out of date, so this one is new. */
  changed: boolean;
  /** Their AI's tailoring, where it's being asked for now. */
  asking?: Promise<KeptTailoring>;
}

/** What a job's detail says of its resume, read without keeping anything. */
export interface WayIn {
  /** The profile in use, which a press tailors it for. */
  profileId: string;
  /** The tailoring kept for it, where there's one and it's up to date. */
  kept?: KeptTailoring;
  /** Whether one was kept and the posting or the profile has changed since. */
  changed: boolean;
  /** What asking their AI would be, where none is kept up to date and an AI of theirs can. */
  offer?: Offer;
}

/** A job tailored for a profile, as the Documents page lists it. */
export interface ForAJob {
  jobId: string;
  /** The job's title and company, as the feed has them now. */
  title: string;
  company: string;
  /** When it was tailored, in milliseconds. */
  at: number;
  /** The tailoring kept for it, where it's up to date; none where it has changed since. */
  kept?: KeptTailoring;
}

export interface Tailorings {
  /**
   * A job's tailoring for a profile, the one in use unless another is named: kept, or code's
   * order, kept now. None where there's nothing to tailor: the job, its posting's words or the
   * profile gone.
   */
  open: (jobId: string, profileId?: string) => Promise<TailoringHere | undefined>;
  /**
   * Asks their AI as `offered`, and keeps its lines with the order; joins a request already
   * running for the job and profile. A request that fails, fails here, one past its time as a
   * timeout, and an offer that has changed since fails as `OfferChanged`, with nothing sent.
   */
  ask: (jobId: string, profileId: string, offered: Offer) => Promise<KeptTailoring>;
  /** Keeps which changes are in use; false where they can't be kept. */
  choose: (jobId: string, profileId: string, on: readonly boolean[]) => Promise<boolean>;
  /**
   * What a job's detail says of its resume, for the profile in use, without keeping anything:
   * none where there's nothing to tailor to.
   */
  wayIn: (jobId: string) => Promise<WayIn | undefined>;
  /**
   * Every job tailored for this profile that's still in the feed, newest first, each up to date or
   * changed since.
   */
  forJobs: (profile: Profile) => Promise<ForAJob[]>;
}

export function tailorings({
  inUse,
  profile,
  profiles,
  entries,
  job,
  posting,
  ais,
  models,
  ask,
  takesAtMost,
  kept,
  now = () => new Date(),
}: OfferFrom & {
  /** The profile in use. */
  inUse: () => Promise<Profile | undefined>;
  /** A profile by its id; none where it's gone. */
  profile: (profileId: string) => Promise<Profile | undefined>;
  /** Every profile, as what's true of the person is all of them. */
  profiles: () => Promise<readonly Profile[]>;
  /** Every entry in the bank. */
  entries: () => Promise<readonly BankEntry[]>;
  /** A job in the feed. */
  job: (jobId: string) => Promise<Job | undefined>;
  /** A job's posting as the feed keeps it. */
  posting: (jobId: string) => Promise<KeptPosting | undefined>;
  /** Runs the request on their AI (`runOnYourAi`), stopped by `signal`. */
  ask: (task: Task<ModelTailoring>, signal: AbortSignal) => Promise<ModelTailoring>;
  /** The longest their AI may take, retries and all, in milliseconds. */
  takesAtMost: number;
  kept: Pick<KeptTailorings, 'of' | 'keep' | 'choose' | 'ofProfile'>;
  now?: () => Date;
}): Tailorings {
  /** Requests running, by the job and the profile. */
  const running = new Map<string, Promise<KeptTailoring>>();

  /** What a job's tailoring would be of: the job, a posting with words and a profile. */
  const tailoringOf = async (jobId: string, profileId?: string) => {
    const [theirs, found, read, all, bank] = await Promise.all([
      profileId === undefined ? inUse() : profile(profileId),
      job(jobId),
      posting(jobId),
      profiles(),
      entries(),
    ]);
    if (theirs === undefined || found === undefined || read === undefined) return undefined;
    if (read.parts.length === 0) return undefined;
    const of: TailorOf = {
      job: found,
      parts: read.parts,
      profile: theirs,
      profiles: all,
      entries: bank,
      now: now(),
    };
    return { of, stamp: read.stamp };
  };

  /** A tailoring to keep of these changes, each switch as it starts or as it was in `before`. */
  const toKeep = (
    jobId: string,
    { of, stamp }: { of: TailorOf; stamp: string },
    changes: readonly Change[],
    asked: boolean,
    before?: KeptTailoring,
  ): ToKeep => ({
    jobId,
    profileId: of.profile.id,
    posting: stamp,
    profile: of.profile.updatedAt,
    at: now().getTime(),
    job: { title: of.job.title, company: of.job.company },
    asked,
    changes,
    on: changes.map((change) => {
      if (change.kind !== 'order' || before === undefined) return startsOn(change);
      // An order is the same order where it's of the same list, so it stays as it was left.
      const was = before.changes.findIndex(
        (other) => other.kind === 'order' && sameList(other.of, change.of),
      );
      return was === -1 ? startsOn(change) : (before.on[was] ?? startsOn(change));
    }),
    planted: [],
  });

  /** Keeps it; where it can't be kept, it's still theirs for this visit. */
  const keeping = (tailoring: ToKeep): Promise<KeptTailoring> =>
    kept.keep(tailoring).catch((error: unknown) => {
      logger.warn('Documents: a tailored resume couldn’t be kept', error);
      return KeptTailoring.parse({
        ...tailoring,
        key: readKey(tailoring.jobId, tailoring.profileId),
      });
    });

  const offerOf = (of: TailorOf) =>
    offerOrWhy(tailorRequest(of).task.needs, TAILOR_OUTPUT_TOKENS, { ais, models });

  return {
    open: async (jobId, profileId) => {
      const read = await tailoringOf(jobId, profileId);
      if (read === undefined) return undefined;
      const found = await kept.of(jobId, read.of.profile, read.stamp);
      const tailoring =
        found !== undefined && 'kept' in found
          ? found.kept
          : await keeping(toKeep(jobId, read, (await tailor(read.of)).changes, false));
      // What asking would be, or why it can't be: none once it's been asked.
      const routed = tailoring.asked ? {} : await offerOf(read.of);
      const asking = running.get(readKey(jobId, read.of.profile.id));
      return {
        tailoring,
        ...routed,
        changed: found !== undefined && 'changed' in found,
        ...(asking === undefined ? {} : { asking }),
      };
    },

    ask: (jobId, profileId, offered) => {
      const key = readKey(jobId, profileId);
      const already = running.get(key);
      if (already !== undefined) return already;
      const asked = (async () => {
        const read = await tailoringOf(jobId, profileId);
        if (read === undefined) throw new OfferChanged(undefined);
        // A stop at the time limit is said as the wait it was, not as a stop of theirs.
        const late = AbortSignal.timeout(takesAtMost);
        const { changes, planted } = await tailor(read.of, async (task) => {
          const offer = await offerFor(task.needs, TAILOR_OUTPUT_TOKENS, { ais, models });
          if (offer === undefined || !sameOffer(offer, offered)) throw new OfferChanged(offer);
          return ask(task, late).catch((error: unknown) => {
            throw late.aborted
              ? new ProviderError('timeout', 'The tailoring took too long.')
              : error;
          });
        });
        // The switches as they are now, as they can be pressed while their AI is asked.
        const before = await kept.of(jobId, read.of.profile, read.stamp);
        const was = before !== undefined && 'kept' in before ? before.kept : undefined;
        return keeping({ ...toKeep(jobId, read, changes, true, was), planted });
      })();
      running.set(key, asked);
      const done = () => {
        running.delete(key);
      };
      asked.then(done, done);
      return asked;
    },

    choose: (jobId, profileId, on) =>
      kept.choose(jobId, profileId, on).catch((error: unknown) => {
        logger.error('Documents: the tailored lines chosen couldn’t be kept', error);
        return false;
      }),

    wayIn: async (jobId) => {
      const read = await tailoringOf(jobId);
      if (read === undefined) return undefined;
      const found = await kept.of(jobId, read.of.profile, read.stamp);
      const current = found !== undefined && 'kept' in found ? found.kept : undefined;
      // Why there's no offer is said on the resume's own page, once they're there.
      const routed = current === undefined ? await offerOf(read.of) : undefined;
      return {
        profileId: read.of.profile.id,
        ...(current === undefined ? {} : { kept: current }),
        changed: found !== undefined && 'changed' in found,
        ...(routed !== undefined && 'offer' in routed ? { offer: routed.offer } : {}),
      };
    },

    forJobs: async (theirs) => {
      const listed = await Promise.all(
        (await kept.ofProfile(theirs.id)).map(async (each) => {
          const [found, read] = await Promise.all([job(each.jobId), posting(each.jobId)]);
          // A job gone from the feed has no page to go to.
          if (found === undefined) return [];
          const current = read?.stamp === each.posting && theirs.updatedAt === each.profile;
          return [
            {
              jobId: each.jobId,
              title: found.title,
              company: found.company,
              at: each.at,
              ...(current ? { kept: each } : {}),
            },
          ];
        }),
      );
      return listed.flat();
    },
  };
}

/** Whether two orders are of the same list: the skills, or the same job or project. */
function sameList(one: Extract<Change, { kind: 'order' }>['of'], other: typeof one): boolean {
  if (one.part === 'skills' || other.part === 'skills') return one.part === other.part;
  return one.part === other.part && one.id === other.id;
}
