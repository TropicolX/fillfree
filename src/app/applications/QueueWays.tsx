import { useContext, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import type { QueueItem } from '../../queue/item';
import { Button } from '../../ui/components/Button';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import styles from './applications.module.css';
import { SkipUnkept, type QueueActions } from './queue-actions';
import { readyToSend, wayOn } from './queue-words';

/*
 * An application's ways on, under its row, where it needs the person or is ready for them to
 * submit (SPEC 4.9): going to its tab, where it has one, carrying it on once
 * they've done their part there, where there's a part of theirs to do, choosing where its
 * employer asks for no AI (SPEC 2.4), and skipping it. Skipping
 * is asked first, as it can't be undone: the queue is done with the job, and its tab, with any
 * answers in it, closes.
 */
/** What the row says where a way on didn't take. */
const FAILED = {
  'carry-on': ERRORS.carryOnUnkept,
  sent: ERRORS.sentUnkept,
  skip: ERRORS.skipUnkept,
  choose: ERRORS.noAiChoiceUnkept,
} as const;

/** The choices where an employer asks for no AI, in the side panel's words, the way on first. */
const NO_AI_WAYS = [
  { choice: 'their-ai', words: 'Use my AI anyway' },
  { choice: 'myself', words: 'Write my own answers' },
] as const;

export function QueueWays({ item, actions }: { item: QueueItem; actions: QueueActions }) {
  const [gone, setGone] = useState(false);
  const [asking, setAsking] = useState(false);
  // Whether skipping closes its tab, asked as the dialog opens, so it says so only where it will.
  const [closes, setCloses] = useState(false);
  const [failed, setFailed] = useState<keyof typeof FAILED>();
  const shown = useContext(ShownAt);
  const [carrying, setCarrying] = useState(false);
  const tab = item.tabId !== undefined && !gone;
  const on = wayOn(item.why);
  return (
    <div className={styles['ways']}>
      {tab && (
        <button
          type="button"
          className={styles['way']}
          aria-label={`Go to it: ${item.title}`}
          onClick={() => {
            // A tab that closes as it's gone to fails here: it's gone all the same.
            void actions.goTo(item).then(
              (shown) => {
                if (!shown) setGone(true);
              },
              () => {
                setGone(true);
              },
            );
          }}
        >
          Go to it
        </button>
      )}
      {gone && <p className={styles['gone']}>Its tab is gone.</p>}
      {readyToSend(item.why) && (
        <button
          type="button"
          className={styles['way']}
          disabled={carrying}
          aria-label={`I sent it: ${item.title}`}
          onClick={() => {
            setFailed(undefined);
            setCarrying(true);
            // Done, the row moves to "Done" as the queue is read again.
            actions.sent(item).catch(() => {
              setCarrying(false);
              setFailed('sent');
            });
          }}
        >
          I sent it
        </button>
      )}
      {on !== undefined && (
        <button
          type="button"
          className={styles['way']}
          disabled={carrying}
          aria-label={`${on}: ${item.title}`}
          onClick={() => {
            setFailed(undefined);
            setCarrying(true);
            // Done, the row moves on to "Up next" as the queue is read again; at a site the person
            // didn't allow, to "Done", skipped.
            const going = on === 'Allow it' ? actions.allow(item) : actions.carryOn(item);
            going.then(
              (went) => {
                if (went === false) setCarrying(false);
              },
              (error: unknown) => {
                setCarrying(false);
                setFailed(error instanceof SkipUnkept ? 'skip' : 'carry-on');
              },
            );
          }}
        >
          {on}
        </button>
      )}
      {item.why === 'asks-no-ai' &&
        NO_AI_WAYS.map(({ choice, words }) => (
          <button
            key={choice}
            type="button"
            className={styles['way']}
            disabled={carrying}
            aria-label={`${words}: ${item.title}`}
            onClick={() => {
              setFailed(undefined);
              setCarrying(true);
              // Done, the row moves on: up next with their AI, or theirs to finish.
              actions.chooseNoAi(item, choice).catch(() => {
                setCarrying(false);
                setFailed('choose');
              });
            }}
          >
            {words}
          </button>
        ))}
      <button
        type="button"
        className={`${styles['way'] ?? ''} ${styles['skip'] ?? ''}`}
        aria-label={`Skip it: ${item.title}`}
        onClick={() => {
          setFailed(undefined);
          void actions.closes(item).then((closing) => {
            setCloses(closing);
            setAsking(true);
          });
        }}
      >
        Skip it
      </button>
      {item.why === 'asks-no-ai' && item.noAi?.company !== undefined && (
        <p className={styles['promise']}>{`fillfree remembers this for ${item.noAi.company}.`}</p>
      )}
      {failed !== undefined && (
        <Failure error={FAILED[failed]} className={styles['gone']} {...shown} />
      )}
      <Dialog
        title="Skip this job?"
        isOpen={asking}
        onOpenChange={(open) => {
          if (!open) setAsking(false);
        }}
      >
        <p>
          {`fillfree stops applying to ${item.title}${closes ? ' and closes its tab' : ''}. You can still apply yourself from the Jobs page.`}
        </p>
        <OverlayActions>
          <Button
            variant="primary"
            onPress={() => {
              setAsking(false);
              actions.skip(item).catch(() => {
                setFailed('skip');
              });
            }}
          >
            Skip it
          </Button>
          <Button
            variant="secondary"
            onPress={() => {
              setAsking(false);
            }}
          >
            Don’t skip
          </Button>
        </OverlayActions>
      </Dialog>
    </div>
  );
}
