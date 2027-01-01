import { useLayoutEffect, useRef, type RefObject } from 'react';
import { ERRORS, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { unstarted, type QueueItem } from '../../queue/item';
import { showToast } from '../../ui/components/Toast';
import type { QueueActions } from './queue-actions';
import type { Lined } from './queue-view';

/*
 * Taking a job out of the queue before fillfree starts on it (DESIGN 7, "A job comes out of the
 * queue"): at once, with a toast and "Undo", which puts it back in its old place. Focus goes on to
 * the row that takes its place, and back to the row with "Undo".
 */

/** Said where fillfree starts on a job in the moment it's taken out, so it stays in the queue. */
export const ALREADY_STARTED = 'fillfree has already started on that one.';

/** Where focus goes once the queue shows the change. */
interface Follow {
  /** Whether it does. */
  shows: (lined: readonly Lined[]) => boolean;
  /** The row's own way, or the one now at a place in the list. */
  to: { id: string } | { at: number };
}

const canGo = (lined: readonly Lined[], id: string) =>
  lined.some(({ item }) => item.id === id && unstarted(item));

export function useTakingOut({
  lined,
  actions,
  onEmptied,
}: {
  lined: readonly Lined[];
  actions: Pick<QueueActions, 'takeOut' | 'putBack'>;
  /** The queue has nothing left in it, so focus can't stay there. */
  onEmptied: () => void;
}): { section: RefObject<HTMLElement | null>; takeOut: (item: QueueItem) => void } {
  const section = useRef<HTMLElement>(null);
  const follow = useRef<Follow>(undefined);

  useLayoutEffect(() => {
    const now = follow.current;
    if (!now?.shows(lined)) return;
    follow.current = undefined;
    const { to } = now;
    // Not one just taken out before it, whose row is still fading where it was.
    const ways = [
      ...(section.current?.querySelectorAll<HTMLElement>('[data-take-out] button') ?? []),
    ].filter((each) => each.closest('[inert]') === null);
    const way =
      'id' in to
        ? ways.find((each) => each.closest(`[data-take-out="${CSS.escape(to.id)}"]`) !== null)
        : (ways[to.at] ?? ways[to.at - 1]);
    const next = way ?? section.current?.querySelector<HTMLElement>('h2');
    if (next) next.focus();
    else onEmptied();
  });

  const putBack = async (item: QueueItem) => {
    follow.current = { shows: (now) => canGo(now, item.id), to: { id: item.id } };
    try {
      await actions.putBack(item);
    } catch (error) {
      logger.error('Applications: a job taken out of the queue couldn’t be put back', error);
      follow.current = undefined;
      showToast({
        text: withCode(ERRORS.queueUnreturned),
        undo: () => putBack(item),
        back: 'It’s back in your queue.',
      });
    }
  };

  const takeOut = async (item: QueueItem) => {
    const at = lined.filter((each) => unstarted(each.item)).findIndex((e) => e.item.id === item.id);
    // Its way is gone too where fillfree has just started on it.
    follow.current = { shows: (now) => !canGo(now, item.id), to: { at } };
    let taken: Awaited<ReturnType<QueueActions['takeOut']>>;
    try {
      taken = await actions.takeOut(item);
    } catch (error) {
      logger.error('Applications: a job couldn’t be taken out of the queue', error);
      follow.current = undefined;
      showToast({ text: withCode(ERRORS.queueRemoveUnkept) });
      return;
    }
    // Gone already, as from another tab, the page reads it gone, with nothing to put back.
    if (taken === 'gone') return;
    if (taken === 'started') {
      showToast({ text: ALREADY_STARTED });
      return;
    }
    const back = taken;
    showToast({
      text: 'Removed from your queue.',
      undo: () => putBack(back),
      back: 'It’s back in your queue.',
    });
  };

  return { section, takeOut: (item) => void takeOut(item) };
}
