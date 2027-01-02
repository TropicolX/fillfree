import { describeError, type HumanError } from '../../ai/error-messages';
import { toProviderError, type ProviderError } from '../../ai/errors';
import { NotKeptError } from '../../ai/not-kept';
import { PROVIDERS, type ProviderRef } from '../../ai/providers';
import { ERRORS } from '../../errors/errors';
import type { Ending, WayOn } from './way-in';

/* What every way in says of how it ended, whichever company it was. */

export const AGAIN: WayOn = { does: 'again', words: 'Try again' };
export const ELSEWHERE: WayOn = { does: 'elsewhere', words: 'Pick another way' };
export const GO_ON: WayOn = { does: 'go-on', words: 'Continue' };
const NOW: WayOn = { does: 'again', words: 'Try now' };

/** Under anything that isn't about them: it's theirs and it's here. */
const SAFE = 'Your resume and answers are safe on this device.';
const SIGNED_IN = 'You’re signed in, so there’s nothing to do again.';
const NEXT_TIME = 'fillfree asks it again the next time there’s something to write.';

/** They said no, or left: nothing went wrong, and nothing was kept. */
export const notConnected = (why: string): Ending => ({
  title: 'Nothing was connected.',
  body: why,
  isCalm: true,
  ways: [AGAIN, ELSEWHERE],
});

/** The browser asked, and the answer was no. */
export const notAllowed = (company: string): Ending =>
  notConnected(
    `Your browser asks before fillfree talks to ${company}. Try again, and choose Allow.`,
  );

/** One of the AI's failures, as an ending. */
export const failed = (
  { title, body, code }: Pick<HumanError, 'title' | 'body' | 'code'>,
  ways: readonly WayOn[] = [AGAIN, ELSEWHERE],
): Ending => ({ title: `${title}.`, body, ...(code === undefined ? {} : { code }), ways });

/** What the company, the network or this computer did, where nothing about the way in is special. */
export function endingOf(error: unknown, ai: ProviderRef): Ending | undefined {
  if (error instanceof NotKeptError) {
    return {
      title: 'Nothing was connected.',
      body: ERRORS.aiUnkept.words,
      code: ERRORS.aiUnkept.code,
      ways: [AGAIN, ELSEWHERE],
    };
  }
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  const words = describeError(failure, ai);
  return failed(
    failure.kind === 'network' && !PROVIDERS[ai.kind].local
      ? { ...words, body: `Check your internet connection. ${SAFE}` }
      : words,
  );
}

/** They're signed in and it's connected, but no model answered: why, and nothing to do again. */
export function waiting(
  failure: ProviderError,
  words: Pick<HumanError, 'title' | 'body' | 'code'>,
): Ending {
  if (failure.kind === 'network') {
    return failed({ ...words, body: `${SIGNED_IN} Check your internet connection.` }, [
      AGAIN,
      GO_ON,
    ]);
  }
  return failed({ ...words, body: `${SIGNED_IN} ${NEXT_TIME}` }, [GO_ON, NOW]);
}

/** The same where a limit is why: when it ends, and another AI till then. */
export const usedUp = (
  words: Pick<HumanError, 'title' | 'body' | 'code'>,
  ways: readonly WayOn[],
): Ending => failed({ ...words, body: `${SIGNED_IN} ${words.body}` }, ways);
