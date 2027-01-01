import { useId, useState } from 'react';
import { NAMED_ERRORS, named } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Refused } from '../../ui/components/States';
import styles from './feed.module.css';

/** The way to a posting on its employer's own site. */
export function ReadItThere({ at }: { at: string }) {
  return (
    <ButtonLink variant="link" href={at} target="_blank" rel="noreferrer">
      Read it there
    </ButtonLink>
  );
}

/**
 * A job whose posting is on its employer's own site, where fillfree reads none until it's let into
 * every site (DESIGN 7, "Postings on employers' own sites"): the way to it there, and to have it
 * here, with what the browser will ask and what fillfree does with a yes.
 */
export function ShowItHere({
  on,
  at,
  allow,
  onAllowed,
}: {
  /** Where the posting is, in words: "its page at Northwind Freight". */
  on: string;
  /** Its address there. */
  at: string;
  /** Asks the browser for every site, straight from the press. */
  allow: () => Promise<boolean>;
  onAllowed: () => void;
}) {
  const why = useId();
  const [answer, setAnswer] = useState<'refused' | 'unasked'>();
  const press = () => {
    // So that a second no is said again.
    setAnswer(undefined);
    allow().then(
      (allowed) => {
        if (allowed) onAllowed();
        else setAnswer('refused');
      },
      (error: unknown) => {
        logger.warn('Jobs: the browser couldn’t ask for every site', error);
        setAnswer('unasked');
      },
    );
  };
  return (
    <div className={styles['showIt']}>
      <p className={styles['showItLead']}>
        The whole posting is on {on}. fillfree can read it there and show it here.
      </p>
      <div className={styles['waysOn']}>
        <Button variant="secondary" aria-describedby={why} onPress={press}>
          Show it here
        </Button>
        <ReadItThere at={at} />
      </div>
      {answer === 'refused' && (
        <Refused title="You didn’t allow it.">
          fillfree hasn’t read it. To see it here, try again and say yes when your browser asks.
        </Refused>
      )}
      {answer === 'unasked' && (
        <Failure
          error={named(NAMED_ERRORS.siteAsked, 'every website')}
          className={styles['problem']}
          step="jobs"
          role="status"
        />
      )}
      <p id={why} className={styles['showItWhy']}>
        Your browser asks once, about all websites, as each employer has its own. fillfree reads
        only the page of a job you open, and still asks before it fills in a form on a new site.
      </p>
    </div>
  );
}
