import { NEW_GRAD_LIST } from '../../boards/new-grad';
import { foundOnName, listedName } from '../../feed/names';
import type { Job } from '../../jobs/job';
import styles from './feed.module.css';

/*
 * The boards a job is on, in its row on the Jobs list and in its line on its own page.
 */

const BOARDS = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** Where a job is on a board. */
type Listed = Pick<Job, 'source' | 'sourceId' | 'listing'>;

/**
 * The board a job's row names, of those it's on: the one they look for jobs on, by its name in
 * "Found on", or the one it's from. A row has no room for more beside whose it is and where, and
 * its own page has them all.
 */
export const listedIn = (job: Job, foundOn: string | undefined): Listed =>
  [job, ...job.alsoOn].find((listed) => listedName(listed) === foundOn) ?? job;

/**
 * Each board the job is on, or the ones given, by name, as a list in words, each name a link to its
 * listing there, or to a list that has none of each. Startup Jobs' terms ask that its link says the
 * job's title, which is there already for whoever sees it.
 */
export function FoundOn({
  job,
  listed = [job, ...job.alsoOn],
}: {
  job: Job;
  listed?: readonly Listed[];
}) {
  // The names, in order, between the list's own words: the nth name is the nth board's.
  const parts = BOARDS.formatToParts(listed.map(foundOnName));
  const names = parts.filter(({ type }) => type === 'element');
  return (
    <>
      {parts.map((part) => {
        if (part.type === 'literal') return part.value;
        const { source, sourceId, listing } = listed[names.indexOf(part)] ?? job;
        return (
          <a
            key={`${source}|${sourceId}`}
            href={source === 'new-grad' ? NEW_GRAD_LIST : listing}
            target="_blank"
            rel="noreferrer"
            className={styles['source']}
            aria-label={source === 'startup-jobs' ? `${part.value}: ${job.title}` : undefined}
          >
            {part.value}
            {/* It's a link, and it leaves for the board: said by the arrow, as colour can't. */}
            <svg className={styles['away']} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 18 18 6M8 6h10v10" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        );
      })}
    </>
  );
}
