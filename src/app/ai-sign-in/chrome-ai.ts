import { browserLanguageModel, chromeAi, downloadChromeAi } from '../../ai/adapters/chrome-ai';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES, testConnection } from '../../ai/connections';
import { ProviderError } from '../../ai/errors';
import { endingOf } from './endings';
import type { Going, WayIn, WayStep } from './way-in';

const CONNECTION: Connection = {
  id: 'chrome-ai',
  kind: 'chrome-ai',
  model: 'gemini-nano',
  capabilities: DEFAULT_CAPABILITIES['chrome-ai'],
};

/** How much of the download is here. Once it all is, Chrome still unpacks it before it answers. */
const downloading = (fraction: number): Going =>
  fraction < 1
    ? { small: `${String(Math.round(fraction * 100))}% downloaded.`, done: fraction }
    : { small: 'Chrome is unpacking it. This can take a minute.' };

const IS_HERE: WayStep = { words: 'It’s on this computer', title: 'trying it out.' };
const COMES: WayStep = { words: 'Download it to this computer', title: 'getting it here.' };
const TRIED: WayStep = { words: 'Write with it', title: 'trying it out.' };

/**
 * Chrome's built-in AI (SPEC 2.3, provider 3): downloaded to this computer where it isn't here yet,
 * then tried, and kept once it has answered.
 */
export const chromeAiWayIn = (isHere: boolean): WayIn => {
  /** Whether it can be tried without a look at Chrome first, which may drop it to make room. */
  let here = isHere;
  /** How this try starts: one that failed may have been for Chrome having dropped it. */
  let first = isHere ? IS_HERE : COMES;
  return {
    get steps() {
      return [first, TRIED];
    },
    connect: ({ connections, signal, trial, onAt }) => {
      const api = browserLanguageModel();
      if (api === undefined) {
        return Promise.reject(new ProviderError('unavailable', 'This browser has no built-in AI.'));
      }
      const tryIt = async () => {
        onAt(1, { small: trial && 'One short answer, from your resume.' });
        const provider = chromeAi({ id: CONNECTION.id, api });
        here = false;
        const wrote = await testConnection(provider, signal, trial);
        if (signal.aborted) throw new ProviderError('cancelled', 'Stopped by the user');
        await connections.save(CONNECTION);
        return { connection: CONNECTION, wrote };
      };
      if (here) return tryIt();
      first = COMES;
      onAt(0, isHere ? { small: 'Checking it’s still here.' } : downloading(0));
      // Chrome starts a download only while handling the person's press, so this comes first.
      return downloadChromeAi(
        api,
        (fraction) => {
          onAt(0, downloading(fraction));
        },
        signal,
      ).then(tryIt);
    },
    endingOf: (error) => endingOf(error, { kind: 'chrome-ai' }),
    undo: () => Promise.resolve(),
  };
};
