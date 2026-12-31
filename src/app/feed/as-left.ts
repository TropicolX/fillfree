import type { PageAsked, SearchedBy } from '../../job-board/job-list';
import { LIST_AS_LEFT, type Opening } from '../../job-board/list-as-left';
import type { ListedJob } from '../../job-board/listed';
import type { Job } from '../../jobs/job';
import { isSet } from '../../jobs/search';
import { logger } from '../../lib/logger';
import { sha256 } from '../../lib/sha256';
import type { AppDb } from '../../storage/db';
import type { AskedJob, AskedJobs, AskedPage, ReadOf } from './asked-jobs';
import type { FitInUse } from './fit-scores';

/*
 * The Jobs page's list as it was left (DESIGN 7, "Every job there is"): the first page of it and its
 * counts, kept so they're there as the page opens again. Going through a million jobs takes a second
 * or more, and what that finds takes their place.
 */

/** Goes up as what's kept is written another way, or its jobs' fits are worked out another way. */
const FORM = 3;

/** The list as it was left, and a way to keep it. */
export interface ListAsLeft {
  /**
   * The jobs as they were left, where they're still for the same: they answer with what's kept, and
   * have the ones read now (`now`) answer the rest. Another page than theirs isn't answered at all, as
   * it would be taken for what was left: it's asked of the ones there are now, once they're shown.
   */
  read: (fit: FitInUse | undefined, now: Promise<AskedJobs>) => Promise<AskedJobs | undefined>;
  keep: (fit: FitInUse | undefined, opening: Opening) => Promise<void>;
}

/**
 * Tells whether a list is still for the same: the profile, what they want next, the places they look
 * in, the countries they can work in, as its rows say where they'd need a visa, and the version of
 * fillfree. Hashed, as nothing of a profile deleted since should stay here.
 */
function stampOf(
  fit: FitInUse | undefined,
  { places, theirs }: Pick<Opening['known'], 'places' | 'theirs'>,
  version: string,
) {
  const { profile, wants } = fit?.against ?? {};
  return sha256(
    JSON.stringify([FORM, version, profile, wants, places.toSorted(), theirs.toSorted()]),
  );
}

/** What's kept, as jobs the page can ask. */
class JobsAsLeft implements AskedJobs {
  readonly read: ReadOf;

  constructor(
    private readonly left: Opening,
    private readonly now: Promise<AskedJobs>,
  ) {
    // It's kept once there's nothing more to come.
    this.read = { ...left.known, coming: [], lacks: [], readAt: Date.now(), isAsLeft: true };
  }

  subscribe = () => () => undefined;
  version = () => 0;
  hasOrder = () => false;
  workOut = () => Promise.resolve();
  all = () => Promise.resolve(this.left.all);

  async page(asked: Omit<PageAsked, 'now'>): Promise<AskedPage> {
    const { order, page } = this.left;
    const isKept = !isSet(asked.search) && asked.page === 1 && asked.order === order;
    if (!isKept) return new Promise(() => undefined);
    const { best, why, ...rest } = page;
    // One they've applied to since is no longer the best of them.
    if (best === undefined || asked.sent.has(best)) return rest;
    return { ...rest, best, ...(why && { why }) };
  }

  /** One of its rows is as it was there, till there's more to know of it. */
  async jobAt(address: string): Promise<AskedJob | undefined> {
    const row = this.left.page.rows?.find(({ job }) => job.id === address);
    return row ?? (await this.now).jobAt(address);
  }

  become = async (id: string, job: ListedJob) => (await this.now).become(id, job);
  atCompanyOf = async (job: Pick<Job, 'id' | 'company'>, few: number) =>
    (await this.now).atCompanyOf(job, few);
  othersOf = async (id: string) => (await this.now).othersOf(id);
  ready = async (by: SearchedBy) => (await this.now).ready(by);
}

export function listAsLeft({
  db,
  places,
  theirs,
  version,
}: {
  db: Pick<AppDb, 'board'>;
  /** The places whose jobs they see now. */
  places: () => Promise<readonly string[]>;
  /** The countries they can work in now, or nothing where that can't be read. */
  theirs: () => Promise<readonly string[] | undefined>;
  /** The version of fillfree, as another may have it otherwise. */
  version: string;
}): ListAsLeft {
  return {
    async read(fit, now) {
      try {
        const [kept, seen, them] = await Promise.all([
          db.board.get(LIST_AS_LEFT),
          places(),
          theirs(),
        ]);
        if (kept?.name !== LIST_AS_LEFT) return undefined;
        const isTheSame =
          kept.of === (await stampOf(fit, { places: seen, theirs: them ?? [] }, version));
        return isTheSame ? new JobsAsLeft(kept, now) : undefined;
      } catch (error) {
        logger.warn('Jobs: the list as it was left couldn’t be read', error);
        return undefined;
      }
    },
    async keep(fit, { known, all, page, order }) {
      const { places, theirs, here, newest, at, look } = known;
      const { found, rowCount, elsewhere, best, why } = page;
      // What was new has been seen by the next time.
      const rows = page.rows?.map((row) => ({ ...row, isNew: false })) ?? [];
      try {
        await db.board.put({
          ...{ name: LIST_AS_LEFT, of: await stampOf(fit, known, version), all, order },
          page: {
            ...{ at: page.at, rows, found, rowCount, elsewhere },
            ...(best !== undefined && { best, ...(why && { why }) }),
          },
          known: { places, theirs, here, newest, at, look },
        });
      } catch (error) {
        logger.warn('Jobs: the list couldn’t be kept as it was left', error);
      }
    },
  };
}
