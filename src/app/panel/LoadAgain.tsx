import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/components/Button';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { ErrorState } from '../../ui/components/States';

/**
 * The panel beside an application page nothing of fillfree's answers on, as one open since before
 * it was installed (DESIGN.md section 7): loaded again, it can be read. That clears what's typed
 * there, so with anything in it the press asks first.
 */
export function LoadAgain({
  isTypedIn,
  onReload,
}: {
  /** Whether the page holds anything they put in: so, too, where the browser won't say. */
  isTypedIn: () => Promise<boolean>;
  onReload: () => void;
}) {
  const [looking, setLooking] = useState(false);
  const [asking, setAsking] = useState(false);
  // The page is asked what's in it, which can take a while, and "again" is whichever page is beside
  // the panel by then: an answer that comes once they've gone to another tab loads nothing.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const close = () => {
    setAsking(false);
  };
  return (
    <>
      <ErrorState
        page
        title="fillfree can’t read this page yet."
        action={{
          label: 'Load it again',
          working: 'Checking what’s typed in it',
          pending: looking,
          onPress: () => {
            setLooking(true);
            void isTypedIn().then((typed) => {
              if (!here.current) return;
              setLooking(false);
              if (typed) setAsking(true);
              else onReload();
            });
          },
        }}
      >
        Load it again and fillfree can read it.
      </ErrorState>
      <Dialog
        title="Load this page again?"
        isOpen={asking}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <p>What you’ve put into it will be cleared. Copy anything you want to keep first.</p>
        <OverlayActions>
          <Button
            variant="primary"
            onPress={() => {
              close();
              onReload();
            }}
          >
            Load it again
          </Button>
          <Button variant="link" onPress={close}>
            Not now
          </Button>
        </OverlayActions>
      </Dialog>
    </>
  );
}
