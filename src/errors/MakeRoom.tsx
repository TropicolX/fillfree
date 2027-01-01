import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { logger } from '../lib/logger';
import { room as roomHere, type Room } from '../storage/room';
import { Button, ButtonLink } from '../ui/components/Button';
import { Dialog, OverlayActions } from '../ui/components/Overlay';
import { ERRORS } from './errors';
import { Failure, type Shown } from './Failure';
import styles from './failure.module.css';

/*
 * Something didn't save as the computer has no room for it (DESIGN.md section 6, "No room"): with
 * what didn't save, the way to make some. The jobs fillfree keeps are nearly all it takes up, and
 * they come back, so they give way to what the person wrote.
 */

/** What can go, and where fewer of them are chosen. Left out where a page can't say. */
export interface Clearable {
  /** Whether any jobs are kept here. */
  hasJobs: () => Promise<boolean>;
  clearJobs: () => Promise<unknown>;
  /** The address of the countries whose jobs are kept. */
  countries: string;
}
export const ClearableHere = createContext<Clearable | undefined>(undefined);

/** A failure to save, by its code: fillfree's own data, and a contact added from the panel. */
const isUnsaved = (code: string): boolean =>
  /^E(?:[17]\d\d|313)$/u.test(code) && code !== ERRORS.roomUnmade.code;

/** Whether the computer had no room for the last write. */
export const useNoRoom = (room: Pick<Room, 'isFull' | 'subscribe'> = roomHere): boolean =>
  useSyncExternalStore(room.subscribe, room.isFull);

/** "Make room", under a failure to save there was no room for; nothing under any other. */
export function MakeRoom({
  code,
  lowercase = false,
  ...shown
}: Shown & {
  code: string | undefined;
  /** On the Welcome page, whose words are all in lower case (DESIGN 4). */
  lowercase?: boolean;
}): ReactNode {
  const full = useNoRoom();
  const clearable = useContext(ClearableHere);
  const [asking, setAsking] = useState<'jobs' | 'nothing'>();
  const [stands, setStands] = useState<'clearing' | 'made' | 'unmade'>();
  const made = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (stands === 'made') made.current?.focus();
  }, [stands]);
  if (code === undefined || !isUnsaved(code) || (!full && stands === undefined)) return null;

  const close = () => {
    setAsking(undefined);
    setStands(undefined);
  };
  const clear = async () => {
    setStands('clearing');
    try {
      await clearable?.clearJobs();
      setAsking(undefined);
      setStands('made');
    } catch (error) {
      logger.error('Room: the jobs kept here couldn’t be cleared', error);
      setStands('unmade');
    }
  };
  if (stands === 'made') {
    return (
      <p ref={made} role="status" tabIndex={-1} className={styles['made']}>
        There’s room now. Try that again.
      </p>
    );
  }
  return (
    <>
      <p className={styles['noRoom']}>
        {lowercase ? 'this' : 'This'} computer has no room left for it.{' '}
        <Button
          variant="link"
          inLine
          onPress={() => {
            const ask = clearable?.hasJobs() ?? Promise.resolve(false);
            void ask
              .catch(() => false)
              .then((any) => {
                setAsking(any ? 'jobs' : 'nothing');
              });
          }}
        >
          {lowercase ? 'make room' : 'Make room'}
        </Button>
      </p>
      <Dialog
        title="Make room on this computer"
        isOpen={asking !== undefined}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        {asking === 'nothing' ? (
          <>
            <p>
              Its disk is full, and fillfree has nothing here it can clear for you. Delete some
              files you don’t need, then try again.
            </p>
            <OverlayActions>
              <Button variant="primary" onPress={close}>
                OK
              </Button>
            </OverlayActions>
          </>
        ) : (
          <>
            <p>
              Its disk is full. fillfree can clear the jobs it keeps here, which come back when you
              open Jobs. Nothing you wrote, saved or sent goes with them.
            </p>
            {stands === 'unmade' && (
              <Failure error={ERRORS.roomUnmade} className={styles['unmade']} {...shown} />
            )}
            <OverlayActions>
              <Button
                variant="primary"
                isPending={stands === 'clearing'}
                working="Clearing"
                onPress={() => void clear()}
              >
                Clear those jobs
              </Button>
              {clearable !== undefined && (
                <ButtonLink variant="link" href={clearable.countries} target="_blank">
                  Keep fewer countries
                </ButtonLink>
              )}
            </OverlayActions>
          </>
        )}
      </Dialog>
    </>
  );
}
