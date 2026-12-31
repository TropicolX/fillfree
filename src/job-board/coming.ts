import { z } from 'zod';

/*
 * How far the job board's files have come, told by the background as it fetches them to whichever
 * of fillfree's pages waits for them (DESIGN 7, "Welcome back").
 */

const BoardComing = z.object({
  /** How many jobs there are in all. */
  jobs: z.number(),
  /** How much of what's needed for them is here, 0 to 1. */
  share: z.number().min(0).max(1),
});
export type BoardComing = z.infer<typeof BoardComing>;

const CHANNEL = 'board-coming';
/** The least time between two that are told, in milliseconds: it's drawn as moving all the same. */
const APART = 100;

/** Tells whichever page listens, as often as is worth telling. */
export function comingTeller(now: () => number = Date.now) {
  const channel = new BroadcastChannel(CHANNEL);
  let toldAt = -Infinity;
  return {
    tell: (coming: BoardComing) => {
      if (now() - toldAt < APART && coming.share < 1) return;
      toldAt = now();
      channel.postMessage(coming);
    },
    close: () => {
      channel.close();
    },
  };
}

/** The last that was told, for `useSyncExternalStore`: nothing until something is. */
export function comingNow() {
  const channel = new BroadcastChannel(CHANNEL);
  let last: BoardComing | undefined;
  const listeners = new Set<() => void>();
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    const told = BoardComing.safeParse(data);
    if (!told.success) return;
    last = told.data;
    for (const each of listeners) each();
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    value: () => last,
    close: () => {
      channel.close();
    },
  };
}
