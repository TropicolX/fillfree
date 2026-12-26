import { postingAt } from '../boards/posting';
import { jobOfTitle, titleNamesCompany } from './job-named';
import { companiesIn, namedIn, sameCompany } from './names';

/** The company an application is for, as fillfree knows it (SPEC 4.14's company names). */
export interface CompanyHere {
  /** Its name to put in an answer: as its job, its posting or its page's title writes it, if any. */
  name?: string;
  /** Every name to find it by in words: that, its title's, and its board's own name for it. */
  names: readonly string[];
}

/**
 * The company the application at this address is for: its job's company where fillfree knows its
 * job, else the name its posting gives it, else the one its page's title does (`jobOfTitle`),
 * with its board's own name for it ("harbour-ferries") to find it by too. None where none of them
 * is known.
 */
export function companyHere(
  address: string,
  {
    job,
    posting,
    title,
  }: { job?: string | undefined; posting?: string | undefined; title?: string | undefined },
): CompanyHere | undefined {
  const board = postingAt(address)?.company;
  const titled =
    title !== undefined && titleNamesCompany(address)
      ? jobOfTitle(title, address).company
      : undefined;
  const name = [job, posting, titled].map((each) => each?.trim() ?? '').find((each) => each !== '');
  const names = companiesIn([
    ...(name === undefined ? [] : [name]),
    ...(titled === undefined ? [] : [titled]),
    ...(board === undefined ? [] : [board]),
  ]);
  if (names.length === 0) return undefined;
  return name === undefined ? { names } : { name, names };
}

/**
 * Reads the company the application at an address is for (`companyHere`): its job's, where the
 * tracker keeps the page with a job that names one, else the name its posting gives it, read only
 * then, else the one in its page's `title`, where that's given. Each read that fails is left out,
 * as one that finds nothing is.
 */
export function companyReader({
  recordAt,
  jobAt,
  postingNamed,
}: {
  recordAt: (address: string) => Promise<{ jobId?: string | undefined } | undefined>;
  jobAt: (jobId: string) => Promise<{ company: string } | undefined>;
  postingNamed: (address: string) => Promise<string | undefined>;
}): (address: string, title?: string) => Promise<CompanyHere | undefined> {
  return async (address, title) => {
    const record = await recordAt(address).catch(() => undefined);
    const jobId = record?.jobId;
    const job = jobId === undefined ? undefined : await jobAt(jobId).catch(() => undefined);
    const named = job !== undefined && job.company.trim() !== '';
    const posting = named ? undefined : await postingNamed(address).catch(() => undefined);
    return companyHere(address, { job: job?.company, posting, title });
  };
}

/**
 * The company their words name as the one they're for, as the words write it ("Harbour Ferries
 * Ltd"), to mark on the answer they're kept as and swap on reuse; null where they don't name it.
 */
export function markedIn(words: string, company: CompanyHere | undefined): string | null {
  const named = company === undefined ? undefined : namedIn(words, company.names)[0];
  return named === undefined ? null : words.slice(named.start, named.end);
}

/**
 * Kept words, for the application this company is for (SPEC 4.14: the name marked is "swapped on
 * reuse"): as they are where they name no company, or this one; with this one's name in place of
 * the one they name, each time they name it, where this one's name is known. None where it isn't,
 * nor where the one they name is one they've worked at (`worked`), as what they say of it may be
 * their own past, which no swap may change: nothing can put them right then.
 */
export function wordsFor(
  { words, company: marked }: { words: string; company?: string },
  company: CompanyHere | undefined,
  worked: readonly string[],
): string | undefined {
  if (marked === undefined) return words;
  if (company?.names.some((name) => sameCompany(name, marked)) === true) return words;
  if (worked.some((name) => sameCompany(name, marked))) return undefined;
  const name = company?.name;
  if (name === undefined) return undefined;
  return namedIn(words, [marked]).reduceRight(
    (swapped, { start, end }) => swapped.slice(0, start) + name + swapped.slice(end),
    words,
  );
}
