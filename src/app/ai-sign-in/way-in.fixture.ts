import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError } from '../../ai/errors';
import type { Made } from '../../ai/first-to-answer';
import type { Ending, WayIn } from './way-in';

export const LARK: Connection = {
  ...{ id: 'theirs', kind: 'openrouter', model: 'lark-1' },
  capabilities: DEFAULT_CAPABILITIES.openrouter,
};

type Options = Parameters<WayIn['connect']>[0];

/** A way in the test takes along: each press of it is a try of its own. */
export function led(made: Connection = LARK) {
  const tries: { options: Options; end: PromiseWithResolvers<Made> }[] = [];
  const undone: number[] = [];
  let ending: Ending | undefined;
  const way: WayIn = {
    steps: [
      { words: 'Sign in on their page', title: 'sign in.' },
      { words: 'Find a model', title: 'you’re in.' },
      { words: 'Write with it', title: 'you’re in.' },
    ],
    connect: (options) => {
      const end = Promise.withResolvers<Made>();
      tries.push({ options, end });
      options.signal.addEventListener('abort', () => {
        end.reject(new ProviderError('cancelled', 'Stopped.'));
      });
      options.onAt(0, { small: 'It’s in the next tab.' });
      return end.promise;
    },
    endingOf: (error) =>
      error instanceof ProviderError && error.kind === 'cancelled' ? undefined : ending,
    undo: () => {
      undone.push(tries.length);
      return Promise.resolve();
    },
  };
  const newest = () => {
    const last = tries.at(-1);
    if (last === undefined) throw new Error('Nothing was pressed.');
    return last;
  };
  return {
    ...{ way, undone, tries },
    at: (...told: Parameters<Options['onAt']>) => {
      newest().options.onAt(...told);
    },
    tab: (show: () => void) => {
      newest().options.onTab(show);
    },
    finish: (waits?: Ending) => {
      ending = waits;
      newest().end.resolve({
        connection: made,
        ...(waits && { waits: new ProviderError('overloaded', 'Busy.') }),
      });
    },
    fail: (how: Ending, kind: 'network' | 'auth' = 'network') => {
      ending = how;
      newest().end.reject(new ProviderError(kind, 'No.'));
    },
  };
}
