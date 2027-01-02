import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import type { ProviderKind } from '../../ai/providers';
import type { NoRoute } from '../../ai/router';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Ending } from '../ai-sign-in/way-in';
import { led } from '../ai-sign-in/way-in.fixture';
import { AgentView } from './AgentView';

/* An AI connected in the panel, where the agent's run had none to go on with. */

let root: Root | undefined;
beforeEach(() => page.viewport(380, 800));
afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

const theirs = (id: string, kind: ProviderKind): Connection => ({
  ...{ id, kind, model: 'lark-1' },
  capabilities: DEFAULT_CAPABILITIES[kind],
});
const CHATGPT = theirs('chatgpt', 'chatgpt');
const FREE = theirs(FREE_CONNECTION_ID, 'openrouter');
const CLAUDE = theirs('desktop', 'desktop');
const GEMINI = theirs('gemini', 'gemini');

const CLOSED: Ending = {
  title: 'Nothing was connected.',
  body: 'The sign-in page was closed.',
  isCalm: true,
  ways: [
    { does: 'again', words: 'Try again' },
    { does: 'elsewhere', words: 'Pick another way' },
  ],
};
const NO_PLAN: Ending = {
  title: 'This account has no plan.',
  body: 'It needs one.',
  code: 'E999',
  ways: [
    { does: 'free', words: 'Use free models' },
    { does: 'account', words: 'Sign in with another account' },
  ],
};
const BUSY: Ending = {
  title: 'They’re all busy.',
  body: 'You’re signed in.',
  code: 'E999',
  ways: [
    { does: 'go-on', words: 'Continue' },
    { does: 'again', words: 'Try now' },
  ],
};

function show(
  why: NoRoute,
  {
    here = [],
    signedOut,
    seenNotice = true,
  }: { here?: Connection[]; signedOut?: Connection; seenNotice?: boolean } = {},
) {
  const done: string[] = [];
  const chatGpt = led(CHATGPT);
  const claude = led(CLAUDE);
  const openRouter = led(FREE);
  const connections = {
    list: () => Promise.resolve(here),
    connected: () => Promise.resolve(here),
    signedOut: () => Promise.resolve(signedOut),
    save: () => Promise.resolve(),
    makeDefault: (id: string) => {
      done.push(`uses ${id}`);
      return Promise.resolve();
    },
  };
  const settings = {
    get: () => Promise.resolve(seenNotice as never),
    set: (key: string, value: unknown) => {
      done.push(`${key} ${String(value)}`);
      return Promise.resolve();
    },
  };
  root = createRoot(document.body.appendChild(document.createElement('main')));
  const now = root;
  flushSync(() => {
    now.render(
      createElement(AgentView, {
        shown: { title: 'Fleet Planner', state: { is: 'no-ai', why } },
        connecting: {
          ...{ connections, settings },
          openOthers: () => done.push('other ways'),
          openTheirs: () => done.push('settings'),
          ways: {
            chatGpt: () => chatGpt.way,
            claude: () => claude.way,
            openRouter: () => openRouter.way,
            backTo: ({ kind }) =>
              Object.entries({
                chatgpt: chatGpt.way,
                desktop: claude.way,
                openrouter: openRouter.way,
              }).find(([each]) => each === kind)?.[1],
          },
        },
        onBack: () => done.push('back'),
        onAgain: () => done.push('goes on'),
        onCarryOn: () => done.push('carry on'),
        onAllow: () => done.push('allow'),
        onNoAi: () => done.push('no AI'),
        onShow: () => Promise.resolve(true),
      }),
    );
  });
  return { done, chatGpt, claude, openRouter };
}

const button = (name: string) => page.getByRole('button', { name });
const names = () =>
  page
    .getByRole('button')
    .elements()
    .map((each) => each.textContent);

describe('with no AI to go on with', () => {
  it('follows the way in from its press, and goes on with the run once it has answered', async () => {
    const { done, openRouter } = show('none-connected');
    await expect.element(button('Connect OpenRouter')).toBeVisible();
    expect(names()).toEqual([
      ...['How this works', 'Continue with ChatGPT', 'How this works', 'Continue with Claude'],
      ...['How this works', 'Connect OpenRouter', 'Other ways', 'Back to the form'],
    ]);

    await button('Connect OpenRouter').click();
    await expect.element(page.getByText('Sign in on their page')).toBeVisible();
    // One thing to do while it's on: to stop it. The keyboard's there.
    expect(names()).toEqual(['Stop']);
    await expect.element(button('Stop')).toHaveFocus();
    openRouter.tab(() => done.push('shown the tab'));
    await button('Show me the tab').click();
    openRouter.at(2);
    openRouter.finish();
    await expect.poll(() => done).toEqual(['shown the tab', `uses ${FREE.id}`, 'goes on']);
    await expect.element(page.getByRole('button')).not.toBeInTheDocument();
  });

  it('has what’s theirs to do in Claude’s app, each with its button', async () => {
    const { done, claude } = show('none-connected');
    await button('Continue with Claude').click();
    const onPress = () => {
      done.push('opened');
      claude.at(1, {
        small: 'Press send.',
        press: { words: 'Open it again', isAgain: true, onPress },
      });
    };
    claude.at(1, { small: 'It opens.', press: { words: 'Open it', isAgain: false, onPress } });
    await expect.element(button('Open it')).toHaveFocus();
    await button('Open it').click();
    await expect.element(button('Open it again')).toHaveFocus();
    expect(names()).toEqual(['Open it again', 'Stop']);
    claude.at(2);
    claude.finish();
    await expect.poll(() => done).toEqual(['opened', `uses ${CLAUDE.id}`, 'goes on']);
  });

  it('says how it ended in the same place, with the way on', async () => {
    const { done, chatGpt, openRouter } = show('none-connected');
    await button('Continue with ChatGPT').click();
    chatGpt.fail(CLOSED);
    await expect.element(page.getByText('Nothing was connected.').first()).toBeVisible();
    await expect.element(button('Try again')).toHaveFocus();
    expect(names()).toEqual(['Try again', 'Pick another way', 'Back to the form']);
    await button('Try again').click();
    chatGpt.fail(NO_PLAN);
    await button('Use free models').click();
    await expect.element(button('Stop')).toBeVisible();
    expect(openRouter.tries).toHaveLength(1);
    openRouter.fail(CLOSED);
    // Another way: what there was to pick from is back.
    await button('Pick another way').click();
    await expect.element(button('Continue with ChatGPT')).toBeVisible();
    await button('Other ways').click();
    await button('Back to the form').click();
    expect(done).toEqual(['other ways', 'back']);
  });

  it('takes back a sign-in nothing came of as they go back to the form', async () => {
    const { done, openRouter } = show('none-connected');
    await button('Connect OpenRouter').click();
    openRouter.fail(CLOSED);
    await button('Back to the form').click();
    expect(done).toEqual(['back']);
    expect(openRouter.undone).toHaveLength(1);
  });

  it('keeps one that can’t answer yet, and leads back to the form', async () => {
    const { done, openRouter } = show('none-connected');
    await button('Connect OpenRouter').click();
    openRouter.finish(BUSY);
    await button('Continue').click();
    // It can't be what's used from here on, and the run can't go on with it.
    expect(done).toEqual(['back']);
  });

  it('has the ways in again after one that can’t answer yet, stopped or turned from', async () => {
    const { openRouter } = show('none-connected');
    await button('Connect OpenRouter').click();
    openRouter.finish({ ...BUSY, ways: [...BUSY.ways, ...CLOSED.ways.slice(1)] });
    await expect.element(button('Continue')).toHaveFocus();
    // "Continue" is the way back to the form here, so there isn't a second one.
    expect(names()).toEqual(['Continue', 'Try now', 'Pick another way']);
    await button('Pick another way').click();
    await expect.element(button('Continue with ChatGPT')).toBeVisible();
    await expect.element(button('Back to the form')).toBeVisible();

    await button('Connect OpenRouter').click();
    openRouter.finish(BUSY);
    await button('Try now').click();
    await button('Stop').click();
    await expect.element(button('Continue with ChatGPT')).toBeVisible();
    await expect.element(button('Back to the form')).toBeVisible();
    expect(openRouter.undone).toEqual([]);
  });

  it('says once that it’s their ChatGPT plan, before the run goes on', async () => {
    const { done, chatGpt } = show('none-connected', { seenNotice: false });
    await button('Continue with ChatGPT').click();
    chatGpt.finish();
    await expect
      .element(page.getByRole('dialog', { name: 'You’re using your ChatGPT plan' }))
      .toBeVisible();
    expect(done).toEqual(['uses chatgpt']);
    await button('Got it').click();
    await expect
      .poll(() => done)
      .toEqual(['uses chatgpt', 'chatGptPlanNoticeShown true', 'goes on']);
  });

  it('has what’s connected already as it is, where it’s another that’s needed', async () => {
    show('all-spent', { here: [FREE] });
    await expect.element(page.getByText('using its free models', { exact: false })).toBeVisible();
    expect(names()).not.toContain('Connect OpenRouter');
    await expect.element(button('Continue with ChatGPT')).toBeVisible();
  });

  it('has every way in where one they have can’t do it, whatever else is signed out', async () => {
    show('needs-stronger', { here: [theirs('chrome-ai', 'chrome-ai')], signedOut: GEMINI });
    await expect.element(button('Continue with ChatGPT')).toBeVisible();
    await expect.element(button('Continue with Claude')).toBeVisible();
    await expect.element(button('Connect OpenRouter')).toBeVisible();
    expect(names()).not.toContain('Connect your AI again');
  });
});

describe('with theirs signed out', () => {
  it('has the way back to it alone, and leaves it as it was among theirs', async () => {
    const { done, chatGpt } = show('signed-out', { signedOut: CHATGPT });
    await expect.element(button('Continue with ChatGPT')).toBeVisible();
    expect(names()).toEqual(['Continue with ChatGPT', 'Other ways', 'Back to the form']);
    await button('Continue with ChatGPT').click();
    chatGpt.finish();
    await expect.poll(() => done).toEqual(['goes on']);
  });

  it('has the steps in Claude’s app again, for theirs there', async () => {
    const { done, claude } = show('signed-out', { signedOut: CLAUDE });
    await button('Continue with Claude').click();
    claude.finish();
    await expect.poll(() => done).toEqual(['goes on']);
  });

  it('leaves it signed in as they go back to the form, where only its models were out of reach', async () => {
    const { chatGpt } = show('signed-out', { signedOut: CHATGPT });
    await button('Continue with ChatGPT').click();
    chatGpt.fail(CLOSED);
    await button('Back to the form').click();
    expect(chatGpt.undone).toHaveLength(0);
  });

  it('opens where a key is pasted, for one with a key', async () => {
    const { done } = show('signed-out', { signedOut: GEMINI });
    await button('Connect your AI again').click();
    expect(done).toEqual(['settings']);
  });
});
