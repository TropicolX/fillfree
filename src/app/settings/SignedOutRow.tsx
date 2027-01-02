import type { ReactNode, Ref } from 'react';
import type { Connection } from '../../ai/connection';
import { Button } from '../../ui/components/Button';
import { connectionName } from './connection-name';
import styles from './your-ai.module.css';

/** Where a signed-out connection's row is, among the others: what it's told by, and its way out. */
export interface SignedOutRowProps {
  connection: Connection;
  nameId: string;
  nameRef: Ref<HTMLElement>;
  onRemove: () => void;
}

/**
 * A connection in Settings' "Your AI" whose key or sign-in isn't here, as after a restore: it says
 * so by its name, what it needs, and has the way back at its end (`children`), where one that works
 * has "In use". There's nothing of it to test or change till then.
 */
export function SignedOutRow({
  connection,
  nameId,
  nameRef,
  says,
  isSigningIn = false,
  isSignedIn = false,
  onRemove,
  under,
  children,
}: SignedOutRowProps & {
  /** What it needs, or how far a sign-in is. */
  says: string;
  /** While a sign-in is under way there's no removing it. */
  isSigningIn?: boolean;
  /** Signed in again, with its models being tried: it's not signed out any more. */
  isSignedIn?: boolean;
  /** Under the row, across it: a sign-in's steps, or how the last try ended. */
  under?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li data-glide data-opens data-fades-out className={styles['row']}>
      <span className={styles['what']}>
        <span className={styles['heading']}>
          <span id={nameId} tabIndex={-1} className={styles['name']} ref={nameRef}>
            {connectionName(connection)}
          </span>{' '}
          {!isSignedIn && <span className={styles['signedOut']}>Signed out</span>}
        </span>
        <span className={styles['model']}>{says}</span>
      </span>
      {!isSigningIn && (
        <span className={styles['remove']}>
          <Button variant="link" aria-describedby={nameId} onPress={onRemove}>
            Remove
          </Button>
        </span>
      )}
      <span className={styles['choice']}>{children}</span>
      {Boolean(under) && <div className={styles['under']}>{under}</div>}
    </li>
  );
}
