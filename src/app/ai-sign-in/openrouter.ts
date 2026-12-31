import { browser } from 'wxt/browser';
import { aiWords, describeError } from '../../ai/error-messages';
import { toProviderError, type ProviderError } from '../../ai/errors';
import { connectFreeOpenRouter } from '../../ai/openrouter/free-connection';
import { OpenRouterSignInError } from '../../ai/openrouter/sign-in';
import { clockTime } from '../clock';
import type { Outcome, SignIn } from './use-sign-in';

/** When OpenRouter's free requests come back: midnight UTC, in the person's own time. */
function nextUtcMidnight(now = new Date()): string {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return clockTime(at);
}

/** What went wrong, in the person's words, or nothing when they stopped it themselves. */
function outcomeOf(error: unknown): Outcome | undefined {
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  return problemOf(failure);
}

/** A failure's words, what happened and the one thing to do next, and its code. */
function problemOf(failure: ProviderError): Outcome {
  const said = (
    named: Parameters<typeof aiWords>[0],
    names: Partial<Parameters<typeof aiWords>[1]> = {},
  ): Outcome => {
    const { title, body, code } = aiWords(named, { name: 'OpenRouter', ...names });
    return { words: `${title}. ${body}`, code };
  };
  if (failure instanceof OpenRouterSignInError) {
    switch (failure.reason) {
      case 'no-access': {
        const { body, code } = aiWords('siteNotAllowed', { name: 'OpenRouter' });
        return { words: body, code };
      }
      case 'denied':
        return {
          words: 'Nothing was connected. You can try again whenever you like.',
          quiet: true,
        };
      case 'failed':
        return said('signInUnfinished');
      case 'expired':
        return said('signInExpired');
      case 'no-free-models':
        return said('noFreeModels');
    }
  }
  if (failure.kind === 'quota') return said('freeRequestsUsed', { wait: nextUtcMidnight() });
  // The key OpenRouter's own sign-in just made: not one the person pasted.
  if (failure.kind === 'auth') return said('madeKeyRefused');
  if (failure.kind === 'network') {
    const { title, body, code } = describeError(failure, { kind: 'openrouter' });
    return { words: `${title}. ${body}`, ...(code === undefined ? {} : { code }) };
  }
  // Each free model tried was busy, gone or broken: another try may find one free.
  return said('freeModelsBusy');
}

/** Signing in on OpenRouter's page, and trying the account's free models (SPEC 2.3). */
export const openRouterSignIn = (): SignIn => ({
  signingIn: 'Finish on OpenRouter’s page, in the tab fillfree opened.',
  connect: ({ connections, signal, onChecking }) =>
    connectFreeOpenRouter(
      { permissions: browser.permissions, tabs: browser.tabs },
      {
        connections,
        signal,
        onSignedIn: () => {
          onChecking('Signed in. Checking a free model.');
        },
      },
    ),
  outcomeOf,
});
