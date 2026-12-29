import type { ListAsLeft } from './as-left';
import type { FitInUse } from './fit-scores';
import { A_PAGE, isAllRead, opensIn } from './opens-in';
import type { ReadJobs } from './read-jobs';

/**
 * Has the Jobs page's list ready before the page is first opened (DESIGN 7, "Every job there is"):
 * it's gone through and kept as the page would leave it, so the page opens on it as on one it left
 * (`as-left.ts`). Going through a million jobs takes a second or more, which setup's last screen has
 * to spare. Nothing is kept while there are jobs or fits still to come.
 */
export async function listAhead({
  read,
  asLeft,
  seenAt,
  fitAgainst,
}: {
  read: ReadJobs;
  asLeft: Pick<ListAsLeft, 'keep'>;
  /** When they last looked at the feed. */
  seenAt: () => Promise<number>;
  /** The fit against the profile in use, where there's one to measure. */
  fitAgainst: () => Promise<FitInUse | undefined>;
}): Promise<void> {
  const [since, fit] = await Promise.all([seenAt(), fitAgainst()]);
  const jobs = await read({ since, fit });
  const { read: known } = jobs;
  if (!isAllRead(known)) return;
  // Those the feed found are measured one by one, and the order it opens in goes by them too.
  await jobs.workOut(new AbortController().signal);
  const all = await jobs.all();
  const order = all.count === 0 ? undefined : opensIn(known, fit, all.tally);
  if (order === undefined) return;
  const page = await jobs.page({ search: {}, order, page: 1, size: A_PAGE, sent: new Set() });
  await asLeft.keep(fit, { known, all, page, order });
}
