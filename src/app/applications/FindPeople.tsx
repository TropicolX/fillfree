import { useId } from 'react';
import { ButtonLink } from '../../ui/components/Button';
import { peopleSearches } from './people-search';
import styles from './application.module.css';

/*
 * "Find people" under an application's contacts (DESIGN 7, "Finding who's hiring"): searches for
 * the people who hire at its company, each opening in a new tab. None without a company to search
 * for.
 */

export function FindPeople({ company }: { company?: string | undefined }) {
  const title = useId();
  const named = company?.trim() ?? '';
  if (named === '') return null;
  const { linkedin, google } = peopleSearches(named);
  const searches = [
    { href: linkedin, words: `Recruiters at ${named}, on LinkedIn` },
    { href: google, words: `Recruiters and hiring managers at ${named}, on Google` },
  ];
  return (
    <div role="group" className={styles['find']} aria-labelledby={title}>
      <h4 id={title} className={styles['findTitle']}>
        Find people
      </h4>
      <ul className={styles['findLinks']}>
        {searches.map(({ href, words }) => (
          <li key={href}>
            <ButtonLink
              variant="link"
              href={href}
              target="_blank"
              rel="noreferrer"
              aria-label={`${words}, opens in a new tab`}
            >
              {words}
            </ButtonLink>
          </li>
        ))}
      </ul>
      <p className={styles['findLine']}>
        Each opens in a new tab. fillfree doesn’t read those pages.
      </p>
    </div>
  );
}
