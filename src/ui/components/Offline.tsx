import { useSyncExternalStore } from 'react';
import styles from './offline.module.css';
import { Told } from './Told';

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

/**
 * The line itself, said aloud once as it comes: what still works, and what comes back with the
 * connection.
 */
export function Offline({ children }: { children: string }) {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <div>
      <p className={styles['offline']}>
        <b>You’re offline.</b> {children}
      </p>
      <Told>{`You’re offline. ${children}`}</Told>
    </div>
  );
}
