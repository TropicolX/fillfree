import { VisuallyHidden } from 'react-aria-components';
import { NEW_GRAD_LIST } from '../../boards/new-grad';
import { foundOnName } from '../../feed/names';
import type { Job } from '../../jobs/job';
import styles from './feed.module.css';

/*
 * The boards a job is on, in its row on the Jobs list and in its line on its own page.
 */

const BOARDS = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/**
 * Each board the job is on, by name, as a list in words, each name a link to its listing there, or
 * to a list that has none of each. Startup Jobs' terms ask that its link says the job's title, which
 * is there already for whoever sees it.
 */
export function FoundOn({ job }: { job: Job }) {
  const listed = [job, ...job.alsoOn];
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
          >
            {part.value}
            {source === 'startup-jobs' && (
              <VisuallyHidden elementType="span">: {job.title}</VisuallyHidden>
            )}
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
