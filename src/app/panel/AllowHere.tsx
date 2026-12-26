import { useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import { Address } from '../../ui/components/Whole';
import styles from './allow-here.module.css';

/**
 * The panel beside a form on a site the person hasn't allowed fillfree on, as the press of
 * fillfree's icon shows it (DESIGN, "The panel beside a form on a site fillfree may not use yet"):
 * it asks to be allowed there. "Allow this site" asks the browser within the press, and a yes
 * reads the form as beside any allowed site. A no changes the title and the sentence to where it
 * stands, what it means and how to go on; the button stays, as asking again is theirs to do. In a
 * tab "Apply" opened it asks by itself, before it can see whether the form is on this page or one
 * after it, so it says "the form there".
 */
export function AllowHere({
  address,
  onAllow,
  opened = false,
}: {
  /** The page's address, which names its site. */
  address: string;
  /** Asks the browser for the site, straight from the press; says whether it was allowed. */
  onAllow: (address: string) => Promise<boolean>;
  /** Whether the tab was opened to apply for a job, and its page isn't seen yet. */
  opened?: boolean;
}) {
  const site = new URL(address).host;
  // A no is theirs, said as such; a failed ask is fillfree's, said with its code.
  const [answer, setAnswer] = useState<'refused' | 'unasked'>();
  const refused = answer === 'refused';
  const form = opened ? 'the form there' : 'this form';
  const host = (
    <span className={styles['site']}>
      <Address>{site}</Address>
    </span>
  );
  return (
    <EmptyState
      title={
        refused ? (
          <>
            fillfree isn’t allowed <Highlighter size="title">here.</Highlighter>
          </>
        ) : (
          <>
            allow fillfree <Highlighter size="title">here.</Highlighter>
          </>
        )
      }
      action={{
        label: 'Allow this site',
        onPress: () => {
          // A no stays said while the browser asks again; a failed ask goes as it's tried again.
          if (answer === 'unasked') setAnswer(undefined);
          void onAllow(address).then(
            (allowed) => {
              setAnswer(allowed ? undefined : 'refused');
            },
            (error: unknown) => {
              logger.warn('Side panel: the browser’s ask to allow a site failed', error);
              setAnswer('unasked');
            },
          );
        },
      }}
      after={
        answer === 'unasked' && (
          <Failure
            error={ERRORS.siteUnasked}
            role="status"
            className={styles['unasked']}
            step="form"
          />
        )
      }
    >
      {/* A live status from the first, so a no that changes it is heard. */}
      <span role="status">
        {refused ? (
          <>
            You didn’t allow {host}, so fillfree hasn’t read {form}. To fill it, try again and say
            yes when your browser asks.
          </>
        ) : (
          <>
            Once you allow {host}, fillfree can read {form}. You can take it back in Settings.
          </>
        )}
      </span>
    </EmptyState>
  );
}
