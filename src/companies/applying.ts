import type { BankEntry } from '../bank/entry';
import { postingAt } from '../boards/posting';
import type { Profile } from '../profiles/profile';
import { pageOf } from '../tracker/records-repository';
import type { Theirs } from './leftover';
import { companiesIn } from './names';

/*
 * Whose names count where a saved answer is checked before it's sent (SPEC 4.14's company names):
 * the companies the person is applying to, and those they've worked at.
 */

/**
 * An application fillfree keeps, in the tracker or the queue: its job, where known, its page, and
 * the company it was given. One added by hand may have no page.
 */
export interface ApplicationAt {
  jobId?: string | undefined;
  address?: string | undefined;
  company?: string | undefined;
}

/**
 * The companies they're applying to, each once: every application's job's company, where its job
 * is known and names one, else the employer its address names on its board (a board's own name
 * for it, "harbour-ferries", which `namedIn` finds as "Harbour Ferries"), else the company it was
 * given, as one added by hand is.
 */
export function applyingTo(
  applications: readonly ApplicationAt[],
  companyOf: (jobId: string) => string | undefined,
): string[] {
  return companiesIn(
    applications.flatMap(({ jobId, address, company: given }) => {
      const named = jobId === undefined ? undefined : companyOf(jobId)?.trim();
      const company =
        named === undefined || named === ''
          ? ((address === undefined ? undefined : postingAt(address)?.company) ?? given?.trim())
          : named;
      return company === undefined || company === '' ? [] : [company];
    }),
  );
}

/**
 * The companies they've worked at, each once: every job on every resume profile of theirs, and
 * every job a story of theirs happened at, whichever profile is in use.
 */
export function workedAt(
  profiles: readonly Pick<Profile, 'experience'>[],
  entries: readonly BankEntry[],
): string[] {
  return companiesIn([
    ...profiles.flatMap(({ experience }) => experience.map(({ company }) => company)),
    ...entries.flatMap(({ where }) => (where?.kind === 'job' ? [where.name] : [])),
  ]);
}

/** Where whose names count are read from: the tracker, the queue, the feed, profiles and bank. */
export interface TheirStores {
  records: { list: () => Promise<readonly ApplicationAt[]> };
  queue: { all: () => Promise<readonly ApplicationAt[]> };
  jobs: { get: (jobId: string) => Promise<{ company: string } | undefined> };
  profiles: { list: () => Promise<readonly Pick<Profile, 'experience'>[]> };
  bank: { list: () => Promise<readonly BankEntry[]> };
}

/** An address as the tracker keeps its page (`pageOf`), or as it is where it isn't one. */
const pageKey = (address: string): string => {
  try {
    return pageOf(address);
  } catch {
    return address;
  }
};

/**
 * Whose names count, read afresh: the companies of every application the tracker and the queue
 * keep (`applyingTo`) but the one at this page, which the words are for, and every job of theirs
 * (`workedAt`). What can't be read is left out.
 */
export async function theirsIn(stores: TheirStores, here?: string): Promise<Theirs> {
  const none = () => [];
  const [recorded, queued, profiles, entries] = await Promise.all([
    stores.records.list().catch(none),
    stores.queue.all().catch(none),
    stores.profiles.list().catch(none),
    stores.bank.list().catch(none),
  ]);
  // The application at this page is the one the words are for, whatever else names its company:
  // never another.
  const page = here === undefined ? undefined : pageKey(here);
  const applications = [...recorded, ...queued].filter(
    ({ address }) => address === undefined || pageKey(address) !== page,
  );
  const ids = new Set(applications.flatMap(({ jobId }) => (jobId === undefined ? [] : [jobId])));
  const companies = await Promise.all(
    [...ids].map(async (id) => {
      const job = await stores.jobs.get(id).catch(() => undefined);
      return [id, job?.company] as const;
    }),
  );
  const companyOf = new Map(companies);
  return {
    applying: applyingTo(applications, (id) => companyOf.get(id)),
    worked: workedAt(profiles, entries),
  };
}
