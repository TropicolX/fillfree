import { browser } from 'wxt/browser';
import { aiWords } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { connectFreeOpenRouter, freeConnection } from '../../ai/openrouter/free-connection';
import { OpenRouterSignInError } from '../../ai/openrouter/sign-in';
import type { AiErrorName } from '../../errors/ai';
import { clockTime } from '../clock';
import {
  AGAIN,
  ELSEWHERE,
  endingOf,
  failed,
  GO_ON,
  notAllowed,
  notConnected,
  usedUp,
  waiting,
} from './endings';
import type { Ending, WayIn } from './way-in';

const NAME = 'OpenRouter';
const PRIVACY_SETTINGS = 'https://openrouter.ai/settings/privacy';

/** When OpenRouter's free requests come back: midnight UTC, in the person's own time. */
function nextUtcMidnight(now = new Date()): string {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return clockTime(at);
}

const wordsOf = (named: AiErrorName, names: { wait?: string } = {}) =>
  aiWords(named, { name: NAME, ...names });

function endingFor(error: unknown): Ending | undefined {
  const failure = toProviderError(error);
  if (failure instanceof OpenRouterSignInError) {
    switch (failure.reason) {
      case 'no-access':
        return notAllowed(NAME);
      case 'closed':
        return notConnected('The sign-in page was closed before it finished.');
      case 'denied':
        return notConnected('fillfree wasn’t given the go-ahead on OpenRouter’s page.');
      case 'failed':
        return failed(wordsOf('signInUnfinished'));
      case 'expired':
        return failed(wordsOf('signInExpired'));
      case 'no-free-models':
        return failed(wordsOf('noFreeModels'), [
          { href: PRIVACY_SETTINGS, words: 'Open its privacy settings' },
          AGAIN,
          ELSEWHERE,
        ]);
    }
  }
  // The key OpenRouter's own sign-in just made: not one the person pasted.
  if (failure.kind === 'auth') return failed(wordsOf('madeKeyRefused'));
  return endingOf(error, { kind: 'openrouter' });
}

/** Signing in on OpenRouter's page, and trying the account's free models (SPEC 2.3). */
export const openRouterWayIn = (): WayIn => {
  /** The key the sign-in gave, from here: the next try starts at the models. */
  let key: string | undefined;
  return {
    steps: [
      { words: 'Sign in on OpenRouter’s page', title: 'sign in on their page.' },
      { words: 'Find a free model', title: 'you’re in.' },
      { words: 'Write with it', title: 'you’re in.' },
    ],
    connect: ({ connections, signal, trial, onAt, onTab }) => {
      const signedIn = () => {
        onAt(1, { small: 'Signed in.' });
      };
      const options = {
        ...{ connections, signal, trial, onTab },
        onSignedIn: (given: string) => {
          key = given;
          signedIn();
        },
        onTrying: () => {
          onAt(2, { small: trial && 'One short answer, from your resume.' });
        },
      };
      if (key !== undefined) {
        signedIn();
        return freeConnection(key, options);
      }
      onAt(0, { small: 'It’s in the next tab. This page carries on when you’re done.' });
      return connectFreeOpenRouter(
        { permissions: browser.permissions, tabs: browser.tabs },
        options,
      );
    },
    endingOf: (error, isKept) => {
      if (!isKept) return endingFor(error);
      const failure = toProviderError(error);
      if (failure.kind === 'quota') {
        return usedUp(wordsOf('freeRequestsUsed', { wait: nextUtcMidnight() }), [GO_ON, ELSEWHERE]);
      }
      // Each free model tried was busy, gone or broken: another try may find one free.
      return waiting(failure, wordsOf(failure.kind === 'network' ? 'unreached' : 'freeModelsBusy'));
    },
    undo: () => {
      key = undefined;
      return Promise.resolve();
    },
  };
};
