import { z } from 'zod';

/*
 * How far the job board's files have come, told by the background as it fetches them to whichever
 * of fillfree's pages waits for them (DESIGN 7, "Welcome back").
 */

const Share = z.number().min(0).max(1);
const BoardComing = z.object({
  /** How many jobs there are in all. */
  jobs: z.number(),
  /** How much of what's needed for them is here, 0 to 1. */
  share: Share,
  /** How much of each shelf's jobs is. */
  shelves: z.array(z.object({ shelf: z.string(), jobs: z.number(), share: Share })),
  /** And how much of what says how well they fit. */
  fit: Share,
});
export type BoardComing = z.infer<typeof BoardComing>;

/**
 * How many open jobs the board has, once that's known, and how much of them is here, 0 to 1: of
 * every shelf but those `leftOut`.
 */
export function openJobsOf(
  told: BoardComing | undefined,
  leftOut: readonly string[] = [],
): { all: number | undefined; share: number } {
  if (told === undefined) return { all: undefined, share: 0 };
  const shelves = told.shelves.filter(({ shelf }) => !leftOut.includes(shelf));
  const all = shelves.reduce((sum, { jobs }) => sum + jobs, 0);
  const here = shelves.reduce((sum, { jobs, share }) => sum + jobs * share, 0);
  return { all, share: all === 0 ? 0 : here / all };
}

const CHANNEL = 'board-coming';
/** The least time between two that are told, in milliseconds: it's drawn as moving all the same. */
const APART = 100;

/**
 * Tells whichever page listens, as often as is worth telling: the last of what comes in between is
 * told once it's time, as nothing may come after it for a while.
 */
export function comingTeller() {
  const channel = new BroadcastChannel(CHANNEL);
  let last: BoardComing | undefined;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const say = () => {
    waiting = undefined;
    if (last === undefined) return;
    channel.postMessage(last);
    last = undefined;
    waiting = setTimeout(say, APART);
  };
  return {
    tell: (coming: BoardComing) => {
      last = coming;
      if (waiting === undefined) say();
    },
    close: () => {
      clearTimeout(waiting);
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
