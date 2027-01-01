import { createContext, useContext, useId, useSyncExternalStore, type ReactNode } from 'react';
import { NeedsHere } from './needs-here';
import styles from './offline.module.css';
import { Told } from './Told';

/*
 * The browser without a connection (DESIGN.md section 6, "Offline"): one line at the top of the
 * page, there while it lasts and gone by itself after, and another over each press that needs one.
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

/** Whether their AI runs on this computer, and so answers with no connection. */
export const AiIsHere = createContext<{
  subscribe: (changed: () => void) => () => void;
  value: () => boolean;
}>({ subscribe: () => () => undefined, value: () => false });

/**
 * A press that needs a connection, said over it while there's none, before it's pressed. Gone by
 * itself with the connection, and the press keeps its place and the keyboard's through both.
 */
export function NeedsInternet({
  ai = false,
  where = true,
  alone = false,
  children,
}: {
  /** It's their AI that answers, which may be on this computer. */
  ai?: boolean;
  /** Whether it needs one now: a press that changes with what it does is one and the same. */
  where?: boolean;
  /** Nothing round it spaces what's in it, so the line keeps the press off itself. */
  alone?: boolean;
  children: ReactNode;
}) {
  const offline = useOffline();
  const here = useContext(AiIsHere);
  const isHere = useSyncExternalStore(here.subscribe, here.value);
  const id = useId();
  const waits = where && offline && !(ai && isHere);
  return (
    <>
      {waits && (
        <p id={id} className={`${styles['needs'] ?? ''} ${alone ? (styles['alone'] ?? '') : ''}`}>
          {ai ? 'Your AI answers once you’re back online.' : 'This works once you’re back online.'}
        </p>
      )}
      <NeedsHere.Provider value={waits ? id : undefined}>{children}</NeedsHere.Provider>
    </>
  );
}
