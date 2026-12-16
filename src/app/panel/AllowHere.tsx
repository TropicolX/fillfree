import { useState } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import { Address } from '../../ui/components/Whole';
import styles from './allow-here.module.css';

/**
 * The panel beside a form on a site the person hasn't allowed fillfree on, as the press of
 * fillfree's icon shows it (DESIGN, "The panel beside a form on a site fillfree may not use yet"):
 * it asks to be allowed there. "Allow this site" asks the browser within the press, and a yes
 * reads the form as beside any allowed site. A no is said under the button, which stays, as
 * asking again is theirs to do.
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
  const [refused, setRefused] = useState(false);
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
          setRefused(false);
          void onAllow(address).then(
            (allowed) => {
              if (!allowed) setRefused(true);
            },
            () => {
              setRefused(true);
            },
          );
        },
      }}
      after={
        refused ? (
          <p role="status" className={styles['refused']}>
            {`fillfree didn’t read ${site}.`}
          </p>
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
