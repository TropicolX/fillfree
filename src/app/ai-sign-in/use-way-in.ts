import { useRef, useState } from 'react';
import type { Connections, Trial } from '../../ai/connections';
import { ProviderError, toProviderError } from '../../ai/errors';
import type { Made } from '../../ai/first-to-answer';
import type { ModelChoice } from '../../ai/models';
import { NotKeptError } from '../../ai/not-kept';
import { logger } from '../../lib/logger';
import type { Ending, Going, WayIn } from './way-in';

/** A model for the person to pick, and who's told which. */
export interface Choosing {
  models: readonly ModelChoice[];
  before: ModelChoice | undefined;
  pick: (model: ModelChoice) => void;
}

/** A way in as it stands: one of its steps going on, or how it ended without an answer. */
export type Standing =
  | ({
      is: 'going';
      way: WayIn;
      at: number;
      /** Brings the company's page in front, while they're to sign in on it. */
      show?: () => void;
      /** The models there are to pick one from, while that's what it waits for. */
      choosing?: Choosing;
    } & Going)
  | {
      is: 'ended';
      way: WayIn;
      ending: Ending;
      /** It's connected all the same: they're signed in, and no model could answer yet. */
      isKept: boolean;
    };

/** What an ending says, whole, to be heard. */
const aloud = ({ title, body }: Ending) => `${title} ${body}`;

/**
 * Follows a way in from its press till a model has answered, or it ended without one. `say` reads
 * each change aloud. What's left is the place's own: where it says so, and what comes after.
 */
export function useWayIn({
  connections,
  trial,
  onConnected,
  onEnded,
  say,
}: {
  connections: Pick<Connections, 'list' | 'save'>;
  /** What the first model to answer is asked, where there's somewhere to read the answer. */
  trial?: Trial | undefined;
  /** It's connected, and kept: `waits` where nothing could answer yet, which is shown here. */
  onConnected: (made: Made) => void;
  /** It ended without connecting, which is shown here. */
  onEnded?: (ending: Ending) => void;
  say: (words: string) => void;
}): {
  now: Standing | undefined;
  /** It's connected by this way in, and what comes of that is the place's to show. */
  isBack: boolean;
  /** Call it straight from the press. */
  start: (way: WayIn) => void;
  stop: () => void;
  /** Back to what there was to choose from. */
  leave: () => void;
} {
  const [now, setNow] = useState<Standing>();
  const [isBack, setBack] = useState(false);
  const running = useRef<{ way: WayIn; controller: AbortController; wasKept: boolean }>(undefined);
  const undo = (way: WayIn) =>
    way.undo().catch((error: unknown) => {
      logger.warn('Your AI: a sign-in nothing came of couldn’t be undone', error);
    });

  const start = (way: WayIn) => {
    running.current?.controller.abort();
    const controller = new AbortController();
    // One that's connected and is only being tried again stays, however this try ends.
    const wasKept = now?.is === 'ended' && now.isKept && now.way === way;
    const run = { way, controller, wasKept };
    running.current = run;
    setBack(false);
    const isOn = () => running.current === run;
    let last: { at: number; small?: string | undefined } = { at: -1 };
    const onAt = (at: number, going: Going = {}) => {
      if (!isOn()) return;
      setNow({ is: 'going', way, at, ...going });
      // A new step is said whole. In one that's theirs to do, so is what there is to do now.
      const isNew = at !== last.at;
      const isNext = going.press !== undefined && going.small !== last.small;
      if (!isNew && !isNext) return;
      last = { at, small: going.small };
      say([isNew && way.steps[at]?.words, going.small].filter(Boolean).join('. '));
    };
    way
      .connect({
        ...{ connections, trial, onAt, signal: controller.signal },
        onTab: (show) => {
          if (isOn()) setNow((shown) => (shown?.is === 'going' ? { ...shown, show } : shown));
        },
        choose: (models, before) =>
          new Promise((pick, reject) => {
            controller.signal.addEventListener('abort', () => {
              reject(new ProviderError('cancelled', 'Stopped by the user'));
            });
            const choosing = { models, before, pick };
            if (isOn()) setNow((shown) => (shown?.is === 'going' ? { ...shown, choosing } : shown));
          }),
      })
      .then(
        (made) => {
          // Kept, so it's theirs, even where "Stop" came as it went through.
          if (isOn()) running.current = undefined;
          const ending = made.waits && way.endingOf(made.waits, true);
          setNow(ending && { is: 'ended', way, ending, isKept: true });
          setBack(true);
          if (ending) say(aloud(ending));
          onConnected(made);
        },
        async (error: unknown) => {
          const isStopped = controller.signal.aborted;
          const isRefused =
            !(error instanceof NotKeptError) && toProviderError(error).kind === 'auth';
          // Unless it's being tried again already, which starts from what's here.
          const isLeft = isStopped && !wasKept && running.current?.way !== way;
          if (isLeft || isRefused) await undo(way);
          if (!isOn()) return;
          running.current = undefined;
          // One that was connected still is, unless it's the sign-in itself that was refused.
          const isKept = wasKept && !isRefused;
          const ending = way.endingOf(error, isKept);
          setNow(ending && { is: 'ended', way, ending, isKept });
          setBack(isKept);
          say(ending === undefined ? 'Stopped.' : aloud(ending));
          if (ending) onEnded?.(ending);
        },
      );
  };
  const stop = () => {
    const isTriedAgain = running.current?.wasKept === true;
    running.current?.controller.abort();
    running.current = undefined;
    setNow(undefined);
    setBack(isTriedAgain);
    say(isTriedAgain ? 'Stopped.' : 'Stopped. Nothing was connected.');
  };
  const leave = () => {
    if (now?.is === 'ended' && !now.isKept) void undo(now.way);
    setNow(undefined);
    setBack(false);
  };
  return { now, isBack, start, stop, leave };
}
