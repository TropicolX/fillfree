import { SignInError } from '../../ai/chatgpt/authorize';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { chatGptConnection, connectChatGpt } from '../../ai/chatgpt/connect';
import { aiWords, CHATGPT_MANAGE_USAGE, describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { AI_ERRORS } from '../../errors/ai';
import { endingOf, failed, GO_ON, notAllowed, notConnected, usedUp, waiting } from './endings';
import type { Ending, WayIn } from './way-in';

const AI = { kind: 'chatgpt' } as const;

/** What a ChatGPT account with no plan leads to: an AI that costs nothing, or the other account. */
const NO_PLAN: Ending = {
  title: 'This account has no Plus or Pro plan.',
  body: 'fillfree can only use a ChatGPT account that has one.',
  code: AI_ERRORS.planNotEligible.code,
  ways: [
    {
      does: 'free',
      words: 'Use free models',
      also: 'OpenRouter’s models cost nothing, and may keep what you send.',
    },
    { does: 'account', words: 'Sign in with another account' },
  ],
};

function endingFor(error: unknown): Ending | undefined {
  const failure = toProviderError(error);
  if (failure instanceof SignInError) {
    switch (failure.reason) {
      case 'no-access':
        return notAllowed('OpenAI');
      case 'closed':
        return notConnected('The sign-in page was closed before it finished.');
      case 'denied':
        return notConnected('fillfree wasn’t given the go-ahead on OpenAI’s page.');
      case 'no-plan':
        return NO_PLAN;
      // Trying again is the way for each: an unregistered client registers anew on the next try.
      case 'failed':
      case 'signed-out':
      case 'unregistered':
        return failed(aiWords('signInUnfinished', { name: 'OpenAI' }));
    }
  }
  if (failure.details.code === 'subscription_sharing_user_not_eligible') return NO_PLAN;
  return endingOf(error, AI);
}

/** Signing in with ChatGPT, on OpenAI's page, and trying the plan's models (SPEC 2.3). */
export const chatGptWayIn = (): WayIn => {
  const account = chatGptAccount();
  /** Who signed in from here: the next try starts at their plan. */
  let who: string | undefined;
  /** Whether the account before had no plan, so the next one should be another. */
  let wantsAnother = false;
  return {
    steps: [
      { words: 'Sign in on OpenAI’s page', title: 'sign in on their page.' },
      { words: 'Check your plan', title: 'you’re in.' },
      { words: 'Write with it', title: 'you’re in.' },
    ],
    connect: ({ connections, signal, trial, onAt, onTab }) => {
      const signedIn = () => {
        onAt(1, { small: `Signed in as ${who ?? 'you'}.` });
      };
      const options = {
        ...{ connections, signal, trial, onTab },
        onSignedIn: ({ email }: { email?: string | undefined }) => {
          who = email ?? 'your ChatGPT account';
          signedIn();
        },
        onTrying: () => {
          onAt(2, { small: trial && 'One short answer, from your resume.' });
        },
      };
      if (who !== undefined) {
        signedIn();
        return chatGptConnection(account, options);
      }
      onAt(0, {
        small: wantsAnother
          ? 'It’s in the next tab. Use the account with the plan.'
          : 'It’s in the next tab. This page carries on when you’re done.',
      });
      return connectChatGpt(account, options);
    },
    endingOf: (error, isKept) => {
      if (!isKept) {
        const ending = endingFor(error);
        wantsAnother = ending === NO_PLAN;
        return ending;
      }
      const failure = toProviderError(error);
      const words = describeError(failure, AI);
      // OpenAI's guidelines: at a usage limit, "Manage usage" is what leads.
      return failure.kind === 'quota'
        ? usedUp({ ...words, body: 'Your ChatGPT settings say when it resets.' }, [
            { href: CHATGPT_MANAGE_USAGE, words: 'Manage usage' },
            GO_ON,
          ])
        : waiting(failure, words);
    },
    undo: async () => {
      if (who === undefined) return;
      who = undefined;
      await account.signOut();
    },
  };
};
