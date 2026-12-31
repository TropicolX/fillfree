import type { RefCallback } from 'react';
import type { Connection } from '../../ai/connection';
import { Button } from '../../ui/components/Button';
import { connectionName } from './connection-name';
import { signedOutWords } from './signed-out-words';
import styles from './your-ai.module.css';

/**
 * A connection in Settings' "Your AI" whose key or sign-in isn't here, as after a restore: it says
 * so by its name, what it needs, and has the way back at its end, where one that works has "In
 * use". There's nothing of it to test or change till then.
 */
export function SignedOutRow({
  connection,
  nameId,
  nameRef,
  isNext,
  onBack,
  onRemove,
}: {
  connection: Connection;
  nameId: string;
  nameRef: RefCallback<HTMLElement>;
  /** Whether bringing this one back is the one thing to do: none of theirs can be used. */
  isNext: boolean;
  /** Signs in again, or asks for its key. */
  onBack: () => void;
  onRemove: () => void;
}) {
  const { needs, action } = signedOutWords(connection);
  return (
    <li data-glide data-opens data-fades-out className={styles['row']}>
      <span className={styles['what']}>
        <span className={styles['heading']}>
          <span id={nameId} tabIndex={-1} className={styles['name']} ref={nameRef}>
            {connectionName(connection)}
          </span>{' '}
          <span className={styles['signedOut']}>Signed out</span>
        </span>
        <span className={styles['model']}>{needs}</span>
      </span>
      <span className={styles['remove']}>
        <Button variant="link" aria-describedby={nameId} onPress={onRemove}>
          Remove
        </Button>
      </span>
      <span className={styles['choice']}>
        <Button
          variant={isNext ? 'primary' : 'secondary'}
          aria-describedby={nameId}
          onPress={onBack}
        >
          {action}
        </Button>
      </span>
    </li>
  );
}
