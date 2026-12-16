import { useEffect } from 'react';
import {
  Button as AriaButton,
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as ToastContent,
  UNSTABLE_ToastQueue as ToastQueue,
  UNSTABLE_ToastRegion as ToastRegion,
} from 'react-aria-components';
import { codeIn } from '../../errors/errors';
import { useErrorShown } from '../../totals/shown';
import { Button } from './Button';
import styles from './toast.module.css';
import { keptWhole } from './Whole';

export interface ToastMessage {
  /** What happened: "Job saved." */
  text: string;
  /**
   * Undoes what happened, when it can be undone. The toast closes once it's done: what it focuses
   * then keeps focus, since the region has nothing to hand back once focus has left it.
   */
  undo?: () => void | Promise<void>;
}

/**
 * fillfree's toasts, one at a time. React Aria's toast parts are still marked unstable in 1.22, so
 * they're used here and nowhere else: a change to them stays in this file.
 */
const queue = new ToastQueue<ToastMessage>({ maxVisibleToasts: 1 });

/**
 * Says something happened (DESIGN.md section 6). It replaces the toast showing: a queued one would
 * come back later on a fresh timer, and an old "Undo" mustn't. It closes by itself after 5
 * seconds, or 10 when it can be undone; hovering or focusing it holds it open.
 */
export function showToast(message: ToastMessage): void {
  queue.clear();
  queue.add(message, { timeout: message.undo ? 10_000 : 5_000 });
}

/** A toast's words. One that says an error is counted by its code as it's shown (SPEC 2.9). */
function ToastWords({ text }: { text: string }) {
  useErrorShown(codeIn(text));
  return <Text slot="title">{keptWhole(text)}</Text>;
}

/**
 * Where toasts appear, bottom centre. Rendered once, at the root of a page, and a toast goes with
 * it: a step the person has left takes its toast along, so coming back to it brings no old "Undo",
 * one that would reach the step as it was.
 */
export function Toasts() {
  useEffect(
    () => () => {
      queue.clear();
    },
    [],
  );
  return (
    <ToastRegion queue={queue} className={styles['region']} aria-label="notifications">
      {({ toast }) => (
        <AriaToast toast={toast} className={styles['toast']} data-surface="inverse">
          <ToastContent className={styles['content']}>
            <ToastWords text={toast.content.text} />
          </ToastContent>
          {toast.content.undo !== undefined && (
            <Button
              variant="secondary"
              onPress={() => {
                void Promise.resolve(toast.content.undo?.()).finally(() => {
                  queue.close(toast.key);
                });
              }}
            >
              Undo
            </Button>
          )}
          <AriaButton slot="close" className={styles['dismiss']} aria-label="Dismiss">
            <svg viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
              <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeLinecap="round" />
            </svg>
          </AriaButton>
        </AriaToast>
      )}
    </ToastRegion>
  );
}
