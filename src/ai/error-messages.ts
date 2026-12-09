import { capitalized } from '../lib/text';
import type { ProviderError } from './errors';
import { PROVIDERS, providerName, type ProviderRef } from './providers';

export type ErrorAction =
  | { kind: 'retry'; label: string }
  | { kind: 'settings'; label: string }
  | { kind: 'sign-in'; label: string }
  | { kind: 'link'; label: string; href: string };

/** An error as the user reads it: what happened, what to do, and the one button that does it. */
export interface HumanError {
  title: string;
  body: string;
  action?: ErrorAction;
}

/** OpenAI's Sign in with ChatGPT guidelines make this the primary action at a usage limit. */
export const CHATGPT_MANAGE_USAGE = 'https://chatgpt.com/settings/usage';

const retry: ErrorAction = { kind: 'retry', label: 'Try again' };
const settings: ErrorAction = { kind: 'settings', label: 'Open settings' };

/** "26 seconds", "about 3 minutes", "about 8 hours". */
export function waitPhrase(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 90) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `about ${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return `about ${hours} hour${hours === 1 ? '' : 's'}`;
}

/**
 * Words for every failure, in fillfree's voice (DESIGN.md section 4): sentence case, product names
 * in their own case, "fillfree" always lowercase, and OpenAI's required labels exactly as OpenAI
 * words them. A line that starts with a provider's name starts with a capital: "Your endpoint is
 * busy right now".
 */
export function describeError(error: ProviderError, provider: ProviderRef): HumanError {
  const { title, body, action } = wordsFor(error, provider);
  return { title: capitalized(title), body: capitalized(body), ...(action ? { action } : {}) };
}

/** The words for a failure, before their first letter is set. */
function wordsFor(error: ProviderError, provider: ProviderRef): HumanError {
  const name = providerName(provider);
  const where = provider.host ? `${name} at ${provider.host}` : name;
  switch (error.kind) {
    case 'auth':
      // OpenAI: explain it, and don't send the person through a sign-in that can't change it.
      if (
        provider.kind === 'chatgpt' &&
        error.details.code === 'subscription_sharing_user_not_eligible'
      ) {
        return {
          title: "This ChatGPT account can't use its plan here",
          body: 'ChatGPT Plus and Pro plans can run apps like fillfree. You can connect another provider in settings.',
          action: settings,
        };
      }
      if (provider.kind === 'chatgpt') {
        return {
          title: 'Your ChatGPT sign-in has ended',
          body: 'Sign in again to keep using your ChatGPT plan in fillfree.',
          action: { kind: 'sign-in', label: 'Continue with ChatGPT' },
        };
      }
      return {
        title: `${name} didn't accept the key`,
        body: 'Check that the whole key was copied, then paste it again in settings.',
        action: settings,
      };
    case 'rate-limit': {
      const wait = error.details.retryAfterMs;
      return {
        title: `${name} asked fillfree to slow down`,
        body: `It only takes so many requests at a time. Try again in ${wait === undefined ? 'a minute' : waitPhrase(wait)}.`,
        action: retry,
      };
    }
    case 'quota':
      if (provider.kind === 'chatgpt') {
        return {
          title: "You've reached your ChatGPT usage limit",
          body: 'You can see when it resets, or change how much fillfree may use, in your ChatGPT settings.',
          action: { kind: 'link', label: 'Manage usage', href: CHATGPT_MANAGE_USAGE },
        };
      }
      if (provider.kind === 'gemini') {
        return {
          title: "Gemini's daily limit is used up",
          // Google: "Requests per day (RPD) quotas reset at midnight Pacific time."
          body: 'It resets at midnight Pacific time. Until then you can switch to another provider in settings.',
          action: settings,
        };
      }
      return {
        title: `${name} has no credit left`,
        body: `Add credit with ${name}, or switch to another provider in settings.`,
        action: settings,
      };
    case 'overloaded':
      return {
        title: `${name} is busy right now`,
        body: `This is on ${name}'s side. Try again in a few minutes.`,
        action: retry,
      };
    case 'network':
      return PROVIDERS[provider.kind].local
        ? {
            title: `fillfree couldn't reach ${where}`,
            body: `Check that ${name} is running, then try again.`,
            action: retry,
          }
        : {
            title: `fillfree couldn't reach ${name}`,
            body: 'Check your internet connection, then try again.',
            action: retry,
          };
    case 'timeout':
      return {
        title: `${name} took too long to answer`,
        body: 'Try again. Long documents can take a while on slower models.',
        action: retry,
      };
    case 'cancelled':
      return { title: 'Stopped', body: 'You stopped it, so nothing was changed.' };
    case 'bad-request':
      return {
        title: `${name} couldn't handle that request`,
        body: 'Try again, or pick another model in settings.',
        action: settings,
      };
    case 'model-not-found':
      return {
        title: `${name} doesn't have that model`,
        body: 'Pick another model in settings.',
        action: settings,
      };
    case 'refused':
      return {
        title: `${name} declined this request`,
        body: 'Its safety rules stopped it. Try different wording, or another provider.',
        action: settings,
      };
    case 'invalid-output':
      return {
        title: `${name}'s answer came back in the wrong shape`,
        body: 'Try again. If it keeps happening, a stronger model will do better.',
        action: retry,
      };
    case 'too-large':
      return {
        title: `That's more than ${name} can read at once`,
        body: 'Try a shorter document, or a provider that reads more at once, such as Gemini.',
        action: settings,
      };
    case 'unavailable':
      return provider.kind === 'chrome-ai'
        ? {
            title: "Chrome's built-in AI isn't available here",
            body: 'It needs a recent Chrome on a supported computer, with the model downloaded. fillfree can use another provider instead.',
            action: settings,
          }
        : {
            title: `${name} isn't available`,
            body: 'Connect another provider in settings.',
            action: settings,
          };
  }
}
