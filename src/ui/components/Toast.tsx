import { type RefObject, useEffect, useRef } from 'react';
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
import { Highlighter } from './Brand';
import { Button } from './Button';
import styles from './toast.module.css';
import { keptWhole } from './Whole';

export interface ToastMessage {
  /** What happened: "Job saved." */
  text: string;
  /**
   * A part of `text` on the highlighter, swept in as the toast shows: the "Offer." in "Moved to
   * Offer.", the search's best day, its full stop with it (DESIGN.md section 7, "A move to Offer").
   */
  marked?: string;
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
 * seconds, or 10 when it can be undone, or as the person starts writing something else (`Toasts`);
 * hovering or focusing it holds it open.
 */
export function showToast(message: ToastMessage): void {
  queue.clear();
  queue.add(message, { timeout: message.undo ? 10_000 : 5_000 });
}

/** A toast's words. One that says an error is counted by its code as it's shown (SPEC 2.9). */
function ToastWords({ text, marked }: Pick<ToastMessage, 'text' | 'marked'>) {
  useErrorShown(codeIn(text));
  const at = marked === undefined ? -1 : text.indexOf(marked);
  if (marked === undefined || at < 0) return <Text slot="title">{keptWhole(text)}</Text>;
  return (
    <Text slot="title">
      {keptWhole(text.slice(0, at))}
      <Highlighter size="label" sweepAt={0}>
        {marked}
      </Highlighter>
      {keptWhole(text.slice(at + marked.length))}
    </Text>
  );
}

/** Inputs a person doesn't write in: a press is all they take. */
const PRESSED_ONLY = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** Whether the person writes in this: a text box or an editable area. */
function writtenIn(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) return !PRESSED_ONLY.has(target.type);
  return target instanceof HTMLElement && target.isContentEditable;
}

/**
 * Closes the toast once the person starts writing something else (DESIGN.md section 6, "Toasts"):
 * focus going into a field outside it straight after a press, as "Edit" opens one, or something
 * typed or entered in one. Looking about leaves it, and so does a press on the toast. Returns what
 * stops it.
 */
function closingOnceWritingStarts(region: RefObject<HTMLDivElement | null>): () => void {
  const outside = (event: Event) =>
    !(event.target instanceof Node && region.current?.contains(event.target));
  const showing = () => queue.visibleToasts[0]?.key;
  // Only the toast up as the event began, and only once the page has handled it: closed sooner,
  // the render would put a field's old value back over what was just typed, and a toast the act
  // itself shows isn't the one that goes.
  const close = (toast: string | undefined) => {
    if (toast === undefined) return;
    setTimeout(() => {
      if (showing() === toast) queue.close(toast);
    }, 0);
  };
  // The toast that was up at the person's last press outside it, until they next move about.
  let pressedOver: string | undefined;
  const pressed = (event: Event) => {
    if (outside(event)) pressedOver = showing();
  };
  const keyed = (event: KeyboardEvent) => {
    if (!outside(event)) return;
    if (event.key === 'Enter' && writtenIn(event.target)) close(showing());
    else pressedOver = event.key === 'Enter' || event.key === ' ' ? showing() : undefined;
  };
  const focused = (event: FocusEvent) => {
    const toast = showing();
    if (toast !== undefined && toast === pressedOver && outside(event) && writtenIn(event.target)) {
      close(toast);
    }
  };
  const typed = (event: Event) => {
    if (outside(event) && writtenIn(event.target)) close(showing());
  };
  document.addEventListener('pointerdown', pressed, true);
  document.addEventListener('keydown', keyed, true);
  document.addEventListener('focusin', focused, true);
  document.addEventListener('input', typed, true);
  return () => {
    document.removeEventListener('pointerdown', pressed, true);
    document.removeEventListener('keydown', keyed, true);
    document.removeEventListener('focusin', focused, true);
    document.removeEventListener('input', typed, true);
  };
}

/**
 * Where toasts appear, bottom centre. Rendered once, at the root of a page, and a toast goes with
 * it: a step the person has left takes its toast along, so coming back to it brings no old "Undo",
 * one that would reach the step as it was. A toast is about what the person just did, so it goes
 * once they start writing something else (`closingOnceWritingStarts`).
 */
export function Toasts() {
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stop = closingOnceWritingStarts(region);
    return () => {
      stop();
      queue.clear();
    };
  }, []);
  return (
    <ToastRegion ref={region} queue={queue} className={styles['region']} aria-label="notifications">
      {({ toast }) => (
        <AriaToast toast={toast} className={styles['toast']} data-surface="inverse">
          <ToastContent className={styles['content']}>
            <ToastWords text={toast.content.text} marked={toast.content.marked} />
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
