import { capitalized } from '../lib/text';
import { AI_ERRORS, type AiErrorName, type AiNames } from '../errors/ai';
import type { ProviderError } from './errors';
import { PROVIDERS, providerName, type ProviderRef } from './providers';

export type ErrorAction =
  | { kind: 'retry'; label: string }
  | { kind: 'settings'; label: string }
  | { kind: 'sign-in'; label: string }
  | { kind: 'link'; label: string; href: string };

/**
 * An error as the user reads it: what happened, what to do, and the one button that does it, with
 * its code (`src/errors/ai.ts`). A stop the person asked for isn't an error, and has none.
 */
export interface HumanError {
  title: string;
  body: string;
  action?: ErrorAction;
  code?: string;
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
 * Words for every failure, from the table of the AI's failures (`AI_ERRORS`), each with its code:
 * sentence case, product names in their own case, "fillfree" always lowercase. A line that starts
 * with a provider's name starts with a capital: "Your endpoint is busy right now".
 */
export function describeError(error: ProviderError, provider: ProviderRef): HumanError {
  const named = entryFor(error, provider);
  if (named === undefined)
    return { title: 'Stopped', body: 'You stopped it, so nothing was changed.' };
  const name = providerName(provider);
  const wait = error.details.retryAfterMs;
  const action = actionFor(error, provider);
  return {
    ...aiWords(named, {
      name,
      where: provider.host ? `${name} at ${provider.host}` : name,
      wait: wait === undefined ? 'a minute' : waitPhrase(wait),
    }),
    ...(action ? { action } : {}),
  };
}

/**
 * One of the AI's failures, said with `names`, for where the place knows which it is: a sign-in
 * that didn't finish, a site the browser wasn't let reach. Where a name isn't given, the AI's name
 * stands for it, and the wait is "a minute".
 */
export function aiWords(
  named: AiErrorName,
  names: Pick<AiNames, 'name'> & Partial<AiNames>,
): Required<Pick<HumanError, 'code' | 'title' | 'body'>> {
  const entry = AI_ERRORS[named];
  const all: AiNames = { where: names.name, wait: 'a minute', sites: names.name, ...names };
  return {
    code: entry.code,
    title: capitalized(entry.title(all)),
    body: capitalized(entry.body(all)),
  };
}

/** Which of the AI's failures an error is, for this provider; none for a stop they asked for. */
function entryFor(error: ProviderError, provider: ProviderRef): AiErrorName | undefined {
  switch (error.kind) {
    case 'auth':
      if (provider.kind === 'desktop') return 'claudeForgot';
      if (provider.kind !== 'chatgpt') return 'keyRefused';
      // OpenAI: explain it, and don't send the person through a sign-in that can't change it.
      return error.details.code === 'subscription_sharing_user_not_eligible'
        ? 'planNotEligible'
        : 'signInEnded';
    case 'rate-limit':
      return 'slowDown';
    case 'quota':
      if (provider.kind === 'chatgpt') return 'usageLimit';
      return provider.kind === 'gemini' ? 'dailyLimit' : 'noCredit';
    case 'overloaded':
      return 'busy';
    case 'network':
      return PROVIDERS[provider.kind].local ? 'serverUnreached' : 'unreached';
    case 'timeout':
      return 'tooLong';
    case 'bad-request':
      return 'cantHandle';
    case 'model-not-found':
      return 'noSuchModel';
    case 'refused':
      return 'declined';
    case 'invalid-output':
      return 'wrongShape';
    case 'too-large':
      return 'tooLarge';
    case 'unavailable':
      if (provider.kind === 'desktop') return DESKTOP.get(error.details.code) ?? 'unavailable';
      return provider.kind === 'chrome-ai' ? 'chromeAiUnavailable' : 'unavailable';
    case 'cancelled':
      return undefined;
  }
}

/** Why Claude's desktop app didn't answer, each with something else to do about it. */
const DESKTOP = new Map<string | undefined, AiErrorName>([
  ['closed', 'claudeClosed'],
  ['away', 'claudeAway'],
  ['stopped', 'claudeStopped'],
  ['passed-over', 'claudePassedOver'],
  ['older', 'claudeOlder'],
]);
/** What another try may put right, once Claude is open. The rest is in settings. */
const DESKTOP_AGAIN = new Set<string | undefined>(['closed', 'stopped', 'passed-over']);

/** The one button a failure offers. */
function actionFor(error: ProviderError, provider: ProviderRef): ErrorAction | undefined {
  switch (error.kind) {
    case 'auth':
      return provider.kind === 'chatgpt' &&
        error.details.code !== 'subscription_sharing_user_not_eligible'
        ? { kind: 'sign-in', label: 'Continue with ChatGPT' }
        : settings;
    case 'quota':
      return provider.kind === 'chatgpt'
        ? { kind: 'link', label: 'Manage usage', href: CHATGPT_MANAGE_USAGE }
        : settings;
    case 'rate-limit':
    case 'overloaded':
    case 'network':
    case 'timeout':
    case 'invalid-output':
      return retry;
    case 'unavailable':
      return provider.kind === 'desktop' && DESKTOP_AGAIN.has(error.details.code)
        ? retry
        : settings;
    case 'bad-request':
    case 'model-not-found':
    case 'refused':
    case 'too-large':
      return settings;
    case 'cancelled':
      return undefined;
  }
}
