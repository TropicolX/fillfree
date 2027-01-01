import { useSyncExternalStore } from 'react';
import styles from './offline.module.css';

/*
 * The browser without a connection (DESIGN.md section 6, "Offline"): one line at the top of the
 * page, there while it lasts and gone by itself after.
 */

const listen = (changed: () => void) => {
  addEventListener('online', changed);
  addEventListener('offline', changed);
  return () => {
    removeEventListener('online', changed);
    removeEventListener('offline', changed);
  };
};

/** Whether the browser has no connection at all. One it has may still lead nowhere. */
export const useOffline = (): boolean => useSyncExternalStore(listen, () => !navigator.onLine);

/** The line itself, in a region that's there from the start, so it's read out as it comes. */
export function Offline() {
  const offline = useOffline();
  return (
    <div role="status" className={styles['said']}>
      {offline && (
        <p className={styles['offline']}>
          <b>You’re offline.</b> Everything kept on this computer still works. New jobs come in when
          you’re back.
        </p>
      )}
    </div>
  );
}
