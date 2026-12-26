import { REGISTERS } from '../../job-board/job';
import type { Said } from '../../job-board/listed';
import { couldSponsor } from '../../jobs/search';
import styles from './feed.module.css';
import { needsVisa } from './job-words';

/** Each country's register of employers licensed to sponsor a visa, its last word with the arrow. */
const PAGES: Record<(typeof REGISTERS)[number], { words: [string, string]; href: string }> = {
  GB: {
    words: ['the UK’s register of licensed', 'sponsors'],
    href: 'https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers',
  },
  NL: {
    words: ['the Netherlands’ register of recognised', 'sponsors'],
    href: 'https://ind.nl/en/public-register-recognised-sponsors/public-register-work',
  },
};

/**
 * That a job's employer could sponsor a visa, on the job's own page: which register it's on, a link
 * to it, and its name there, as it's matched by name and two companies can share one (DESIGN 7, "Who
 * could sponsor one"). Nothing where its posting says, or for someone who can work there already.
 */
export function OnRegister({
  said,
  theirs,
  className,
}: {
  said: Said | undefined;
  theirs: readonly string[];
  className?: string | undefined;
}) {
  if (!couldSponsor(said) || needsVisa(said, theirs) === false) return null;
  const on = REGISTERS.filter((country) => said?.licensed?.[country] !== undefined);
  return (
    <p className={className}>
      Could sponsor a visa: it’s on{' '}
      {on.map((country, at) => (
        <span key={country}>
          {at > 0 && ' and '}
          <a
            href={PAGES[country].href}
            target="_blank"
            rel="noreferrer"
            className={styles['register']}
          >
            {PAGES[country].words[0]}{' '}
            <span className={styles['registerEnd']}>
              {PAGES[country].words[1]}
              <svg className={styles['away']} viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 18 18 6M8 6h10v10" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </a>{' '}
          as “{said?.licensed?.[country]}”
        </span>
      ))}
      . The posting doesn’t say if it will.
    </p>
  );
}
