import { useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import { Address } from '../../ui/components/Whole';
import styles from './allow-here.module.css';

/** A no at the browser: why nothing was read, and how to read it. */
export const REFUSED =
  'You didn’t allow this site, so fillfree hasn’t read this form. To fill it, try again and say yes when your browser asks.';

/**
 * The panel beside a form on a site the person hasn't allowed fillfree on, as the press of
 * fillfree's icon shows it (DESIGN, "The panel beside a form on a site fillfree may not use yet"):
 * it asks to be allowed there. "Allow this site" asks the browser within the press, and a yes
 * reads the form as beside any allowed site. A no is said under the button, with what it means and
 * how to go on; the button stays, as asking again is theirs to do.
 */
export function AllowHere({
  address,
  onAllow,
}: {
  /** The page's address, which names its site. */
  address: string;
  /** Asks the browser for the site, straight from the press; says whether it was allowed. */
  onAllow: (address: string) => Promise<boolean>;
}) {
  const site = new URL(address).host;
  // A no is theirs, said as such; a failed ask is fillfree's, said with its code.
  const [answer, setAnswer] = useState<'refused' | 'unasked'>();
  return (
    <EmptyState
      title={
        <>
          allow fillfree <Highlighter size="title">here.</Highlighter>
        </>
      }
      action={{
        label: 'Allow this site',
        onPress: () => {
          setAnswer(undefined);
          void onAllow(address).then(
            (allowed) => {
              if (!allowed) setAnswer('refused');
            },
            (error: unknown) => {
              logger.warn('Side panel: the browser’s ask to allow a site failed', error);
              setAnswer('unasked');
            },
          );
        },
      }}
      after={
        answer === 'refused' ? (
          <p role="status" className={styles['refused']}>
            {REFUSED}
          </p>
        ) : answer === 'unasked' ? (
          <Failure
            error={ERRORS.siteUnasked}
            role="status"
            className={styles['refused']}
            lowercase
            step="form"
          />
        ) : undefined
      }
    >
      fillfree can read this form once you allow{' '}
      <span className={styles['site']}>
        <Address>{site}</Address>
      </span>
      . You can take it back in Settings.
    </EmptyState>
  );
}
