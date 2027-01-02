import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Made } from '../../ai/first-to-answer';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { Ended, Followed } from './Followed';
import { useWayIn } from './use-way-in';
import type { Ending, WayIn } from './way-in';
import { LARK, led } from './way-in.fixture';

/* A way in followed from its press to how it ended, in a place that only has room for it. */

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const BUSY: Ending = {
  title: 'They’re all busy.',
  body: 'You’re signed in.',
  code: 'E999',
  ways: [
    { does: 'go-on', words: 'Continue' },
    { does: 'again', words: 'Try now' },
  ],
};
const NO_PLAN: Ending = {
  title: 'This account has no plan.',
  body: 'It needs one.',
  ways: [
    { does: 'free', words: 'Use free models', also: 'They may keep what you send.' },
    { does: 'account', words: 'Sign in with another account' },
    { href: 'https://example.com/plans', words: 'See the plans' },
  ],
};

function show(way: WayIn, offers: readonly ('again' | 'go-on' | 'account' | 'free')[] = ['again']) {
  const said: string[] = [];
  const came: Made[] = [];
  const ended: Ending[] = [];
  const pressed: string[] = [];
  function Place() {
    const [heard, setHeard] = useState('');
    const { now, isBack, start, stop, leave } = useWayIn({
      connections: { list: () => Promise.resolve([]), save: () => Promise.resolve() },
      onConnected: (made) => came.push(made),
      onEnded: (ending) => ended.push(ending),
      say: (words) => {
        said.push(words);
        setHeard(words);
      },
    });
    const go = () => {
      start(way);
    };
    const on = Object.fromEntries(
      offers.map((does) => [does, does === 'again' ? go : () => void pressed.push(does)]),
    );
    return createElement(
      'main',
      null,
      createElement('button', { onClick: go }, 'Connect it'),
      createElement('button', { onClick: leave }, 'Leave it'),
      isBack && createElement('p', null, 'It’s here.'),
      now?.is === 'going' && createElement(Followed, { now, size: 'row', onStop: stop }),
      now?.is === 'ended' && createElement(Ended, { now, size: 'row', on, step: 'settings' }),
      createElement('p', { role: 'log' }, heard),
    );
  }
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const here = root;
  flushSync(() => {
    here.render(createElement(Place));
  });
  return { said, came, ended, pressed };
}

const press = (name: string) => userEvent.click(page.getByRole('button', { name, exact: true }));
const steps = () =>
  [...document.querySelectorAll('ol > li')].map(
    (each) => `${each.getAttribute('data-is') ?? ''}: ${each.textContent}`,
  );

describe('a way in, followed', () => {
  it('says which step it’s on, with the ones done ticked, and each aloud once', async () => {
    const it = led();
    const { said, came } = show(it.way);
    await press('Connect it');
    await expect
      .poll(steps)
      .toEqual([
        'now: Sign in on their pageIt’s in the next tab.',
        'next: Find a model',
        'next: Write with it',
      ]);
    it.at(1, { small: 'Signed in.' });
    await expect
      .poll(steps)
      .toEqual([
        'done: Sign in on their page, done',
        'now: Find a modelSigned in.',
        'next: Write with it',
      ]);
    expect(document.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    // More of the same step, as a download's next percent, isn't read out again.
    it.at(1, { small: 'Two to go.' });
    await expect.element(page.getByText('Two to go.')).toBeVisible();
    it.at(2);
    it.finish();
    await expect.element(page.getByText('It’s here.')).toBeVisible();
    expect(steps()).toEqual([]);
    expect(came).toEqual([{ connection: LARK }]);
    expect(said).toEqual([
      'Sign in on their page. It’s in the next tab.',
      'Find a model. Signed in.',
      'Write with it',
    ]);
  });

  it('brings the company’s page in front, till they’re done there', async () => {
    const it = led();
    show(it.way);
    await press('Connect it');
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Show me the tab' }))
      .not.toBeInTheDocument();
    let shown = 0;
    it.tab(() => {
      shown += 1;
    });
    await press('Show me the tab');
    expect(shown).toBe(1);
    it.at(1);
    await expect
      .element(page.getByRole('button', { name: 'Show me the tab' }))
      .not.toBeInTheDocument();
  });

  it('has the button for what’s theirs to do in another app, and waits on it once it’s pressed', async () => {
    const it = led();
    const { said } = show(it.way);
    await press('Connect it');
    const asks = (isAgain: boolean, small: string) => {
      const words = isAgain ? 'Get it again' : 'Get it';
      const href = isAgain ? { href: '#again' } : {};
      it.at(0, {
        ...{ small, press: { words, isAgain, onPress: () => void presses.push(words), ...href } },
        ...(isAgain && { help: { words: 'Get the app', href: 'https://example.com/app' } }),
      });
    };
    const presses: string[] = [];
    asks(false, 'One small file.');
    /** How much of its mark is filled, where that's known: else it's the one that keeps moving. */
    const filled = () =>
      document
        .querySelector<HTMLElement>('[data-is="now"] [aria-hidden] > *')
        ?.style.getPropertyValue('--done');
    await expect.element(page.getByRole('button', { name: 'Get it' })).toBeVisible();
    expect(filled()).toBe('1');
    await press('Get it');
    asks(true, 'Open it.');
    const again = page.getByRole('link', { name: 'Get it again' });
    await expect.element(again).toHaveAttribute('href', '#again');
    expect(filled()).toBe('');
    await expect
      .element(page.getByRole('link', { name: 'Get the app' }))
      .toHaveAttribute('target', '_blank');
    await userEvent.click(again);
    expect(presses).toEqual(['Get it', 'Get it again']);
    // Looked at every second: what there is to do is said as it changes, and not each time.
    asks(true, 'Open it.');
    asks(true, 'It closed. Open it again.');
    await expect.element(page.getByText('It closed. Open it again.').first()).toBeVisible();
    expect(said.slice(1)).toEqual(['One small file.', 'Open it.', 'It closed. Open it again.']);
  });

  it('fills the step’s own mark where how much is done is known', async () => {
    const it = led();
    show(it.way);
    await press('Connect it');
    it.at(0, { small: '40% downloaded.', done: 0.4 });
    await expect.element(page.getByText('40% downloaded.')).toBeVisible();
    const fill = document.querySelector<HTMLElement>('[data-is="now"] i > i');
    if (fill === null) throw new Error('No fill.');
    const moved = () => new DOMMatrix(getComputedStyle(fill, '::before').transform).m41;
    // Slid out to its left by what's still to come.
    await expect.poll(moved).toBeCloseTo(-0.6 * fill.offsetWidth, 0);
  });

  it('stops when they say so, with what it left taken back, and hears no more of it', async () => {
    const it = led();
    const { said, came, ended } = show(it.way);
    await press('Connect it');
    await press('Stop');
    await expect.poll(steps).toEqual([]);
    expect(it.tries[0]?.options.signal.aborted).toBe(true);
    await expect.poll(() => it.undone).toEqual([1]);
    it.at(1);
    expect(steps()).toEqual([]);
    expect(said.at(-1)).toBe('Stopped. Nothing was connected.');
    expect([came, ended]).toEqual([[], []]);
  });

  it('takes nothing back where they start again at once, from what the first try left', async () => {
    const it = led();
    show(it.way);
    await press('Connect it');
    await press('Connect it');
    await expect.poll(() => it.tries.length).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(it.undone).toEqual([]);
    // Only the newest is still asking anyone.
    expect(it.tries.map(({ options }) => options.signal.aborted)).toEqual([true, false]);
    it.finish();
    await expect.element(page.getByText('It’s here.')).toBeVisible();
    // A word that comes late from one that’s over brings none of it back.
    it.at(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(steps()).toEqual([]);
  });
});

describe('how it ended', () => {
  it('is in its place, said once, with only the ways this place has', async () => {
    const it = led();
    const { said, ended, pressed } = show(it.way, ['account', 'free']);
    await press('Connect it');
    it.fail(NO_PLAN, 'auth');
    await expect.element(page.getByText('This account has no plan.')).toBeVisible();
    await expect
      .element(page.getByText('It needs one. They may keep what you send.'))
      .toBeVisible();
    expect(steps()).toEqual([]);
    await expect
      .element(page.getByRole('link', { name: 'See the plans' }))
      .toHaveAttribute('target', '_blank');
    // An account that's no use to them isn't left signed in.
    expect(it.undone).toEqual([1]);
    expect(said.at(-1)).toBe('This account has no plan. It needs one.');
    expect(ended).toEqual([NO_PLAN]);
    await press('Use free models');
    expect(pressed).toEqual(['free']);
  });

  it('says nothing of what a way costs where that way isn’t here', async () => {
    const it = led();
    show(it.way, ['account']);
    await press('Connect it');
    it.fail(NO_PLAN, 'auth');
    await expect.element(page.getByText('It needs one.')).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Use free models' }))
      .not.toBeInTheDocument();
  });

  it('keeps one that only couldn’t answer yet, whatever they press next', async () => {
    const it = led();
    const { came, said } = show(it.way, ['again', 'go-on']);
    await press('Connect it');
    it.finish(BUSY);
    await expect.element(page.getByText('They’re all busy.')).toBeVisible();
    expect(came).toHaveLength(1);
    await press('Try now');
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await press('Stop');
    await expect.poll(() => said.at(-1)).toBe('Stopped.');
    await expect.element(page.getByText('It’s here.')).toBeVisible();
    await press('Leave it');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(it.undone).toEqual([]);
  });

  it('keeps it where the next try fails too, unless the sign-in itself is refused', async () => {
    const it = led();
    show(it.way, ['again', 'go-on']);
    await press('Connect it');
    it.finish(BUSY);
    await press('Try now');
    it.fail({ ...BUSY, title: 'The network went.' });
    await expect.element(page.getByText('The network went.')).toBeVisible();
    await expect.element(page.getByText('It’s here.')).toBeVisible();
    await press('Leave it');
    await expect.element(page.getByText('The network went.')).not.toBeInTheDocument();
    // They're back at what there was to choose from, and still signed in.
    await expect.element(page.getByText('It’s here.')).not.toBeInTheDocument();
    expect(it.undone).toEqual([]);

    await press('Connect it');
    it.finish(BUSY);
    await press('Try now');
    it.fail(NO_PLAN, 'auth');
    await expect.element(page.getByText('This account has no plan.')).toBeVisible();
    await expect.element(page.getByText('It’s here.')).not.toBeInTheDocument();
    expect(it.undone).toEqual([4]);
  });

  it('leaves one that’s connected as it is, where they turn from it at once', async () => {
    const it = led();
    show(it.way);
    await press('Connect it');
    it.finish(BUSY);
    await expect.element(page.getByText('They’re all busy.')).toBeVisible();
    await press('Leave it');
    await expect.element(page.getByText('They’re all busy.')).not.toBeInTheDocument();
    expect(it.undone).toEqual([]);
  });

  it('takes a sign-in back once they turn away from one that came to nothing', async () => {
    const it = led();
    show(it.way);
    await press('Connect it');
    it.fail({ ...BUSY, title: 'The network went.' });
    await expect.element(page.getByText('The network went.')).toBeVisible();
    // Kept till then, so trying again needn't ask them to sign in once more.
    expect(it.undone).toEqual([]);
    await press('Leave it');
    await expect.element(page.getByText('The network went.')).not.toBeInTheDocument();
    expect(it.undone).toEqual([1]);
  });
});
