import { SignInError } from '../../ai/chatgpt/authorize';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { connectChatGpt } from '../../ai/chatgpt/connect';
import { aiWords, describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { AI_ERRORS } from '../../errors/ai';
import type { Outcome, SignIn } from './use-sign-in';

/** What went wrong, in the person's words, or nothing when they stopped it themselves. */
function outcomeOf(error: unknown): Outcome | undefined {
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  if (failure instanceof SignInError) {
    switch (failure.reason) {
      case 'no-access': {
        const { body, code } = aiWords('siteNotAllowed', { name: 'OpenAI' });
        return { words: body, code };
      }
      case 'denied':
        return {
          words: 'Nothing was connected. You can try again whenever you like.',
          quiet: true,
        };
      case 'no-plan':
        return {
          words:
            'This ChatGPT account has no Plus or Pro plan fillfree can use. Sign in with the one that does.',
          code: AI_ERRORS.planNotEligible.code,
        };
      // Trying again is the way for each: an unregistered client registers anew on the next try.
      case 'failed':
      case 'signed-out':
      case 'unregistered': {
        const { title, body, code } = aiWords('signInUnfinished', { name: 'OpenAI' });
        return { words: `${title}. ${body}`, code };
      }
    }
  }
  // The AI layer's words, so a used-up plan leads to OpenAI's "Manage usage", as its guidelines ask.
  const { title, body, action, code } = describeError(failure, { kind: 'chatgpt' });
  return {
    words: `${title}. ${body}`,
    ...(code === undefined ? {} : { code }),
    ...(action?.kind === 'link' ? { link: { label: action.label, href: action.href } } : {}),
  };
}

/** Signing in with ChatGPT, on OpenAI's page, and trying the plan's models (SPEC 2.3). */
export const chatGptSignIn = (): SignIn => {
  const account = chatGptAccount();
  return {
    signingIn: 'Finish signing in on OpenAI’s page, in the tab fillfree opened.',
    connect: ({ connections, signal, onChecking }) =>
      connectChatGpt(account, {
        connections,
        signal,
        onSignedIn: ({ email }) => {
          const who = email ?? 'your ChatGPT account';
          onChecking(`Signed in as ${who}. Checking your plan’s models.`);
        },
      }).then(({ connection }) => connection),
    outcomeOf,
  };
};
