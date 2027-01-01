import { createElement, type ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { AskStep } from '../../questions/prepare/prepare';
import { fakeRecognition } from '../../speech/fake-recognition';
import { withMotion } from '../../ui/browser-test-motion';
import moment from '../../ui/components/moment.module.css';
import type { TappedStep } from '../../writing/tapped/tapped';
import { fromMenu, inMenu } from './more-menu.fixture';
import type { BegunSteps } from './tap-steps';
import { TapSteps } from './TapSteps';

/* The card that asks a written question in taps (SPEC 4.14), with what a made-up planner taps. */

const QUESTION = 'How do you plan the crossings for a busy week?';
const HOW: AskStep = {
  prompt: 'At Kelpline, how did the week get planned?',
  many: true,
  choices: [
    { name: 'The big crossings go on the board first' },
    { name: 'The skippers see it before anyone else' },
    { name: 'I move boats about when the tide changes' },
  ],
};
const BERTH = {
  name: 'Two boats, one berth',
  scene: 'Two boats were down for the north berth. I rang the skipper and moved one of them.',
};
const LATE = {
  name: 'The late ferry',
  scene: 'The morning ferry came in an hour late, so I loaded it with whoever was on the quay.',
};
const WHAT: AskStep = { prompt: 'Which of these happened?', many: false, choices: [BERTH, LATE] };

let root: Root | undefined;

beforeEach(async () => {
  await page.viewport(414, 896);
});

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type Shown = Partial<ComponentProps<typeof TapSteps>> & {
  /** Whether the card goes as it's done. */
  goes?: boolean;
};

function show(first: Shown = {}) {
  const done: TappedStep[][] = [];
  const said: string[] = [];
  const kept: BegunSteps[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  const drawn = createRoot(host);
  root = drawn;
  let now: Shown = { steps: [HOW, WHAT], ...first };
  const draw = () => {
    const { goes: _, ...card } = now;
    flushSync(() => {
      drawn.render(
        createElement(TapSteps, {
          question: QUESTION,
          hint: '',
          steps: undefined,
          onBegun: (begun) => kept.push(begun),
          onDone: (given) => {
            done.push(given);
            // The card's gone with it, as in the panel.
            if (now.goes === true) drawn.unmount();
          },
          onSkip: () => said.push('skipped'),
          onType: () => said.push('typing'),
          onRead: undefined,
          ...card,
        }),
      );
    });
  };
  draw();
  /** What's ready of it changes, with the card up. */
  const comes = (next: Shown) => {
    now = { ...now, ...next };
    draw();
  };
  return { done, said, kept, comes };
}

const button = (name: string | RegExp) => page.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const line = () => page.getByRole('textbox');
/** Whether the line is all there is, with the room and the words of a place to tell it. */
const isOpen = () =>
  line().element().hasAttribute('data-open') &&
  line().element().getAttribute('placeholder') === 'Tell it like you’d tell a friend';
/** Whether nothing on the card can be pressed any more, as what was given is handed on. */
const isOver = () => document.querySelector('section')?.inert;
const choices = () =>
  [...document.querySelectorAll('[role="group"] button')].map(({ textContent }) => textContent);
const ticked = () =>
  [...document.querySelectorAll('[role="group"] button[aria-pressed="true"]')].map(
    ({ textContent }) => textContent,
  );
/** What's drawn in the choices' place while they're made ready. */
const rows = () =>
  [...document.querySelectorAll('section [aria-hidden="true"] > div')].map((each) =>
    each.getBoundingClientRect(),
  );
const [BOARD, SKIPPERS] = HOW.choices;
const WAITING = 'Working out what to ask you…';
const NEXT = 'Working out what to ask next…';

describe('a written question asked in two steps of taps', () => {
  it('is how they do it, all that’s true, and then one thing that happened, which is the last', async () => {
    const { done } = show();
    await expect.element(page.getByRole('heading', { name: QUESTION })).toBeVisible();
    await expect.element(page.getByText('1 of 2')).toBeVisible();
    await expect.element(page.getByText('Tap all that’s true.')).toBeVisible();
    // Nothing's under the question where the form says nothing there.
    expect([...document.querySelectorAll('p')].filter((each) => each.textContent === '')).toEqual(
      [],
    );
    await press(BOARD?.name ?? '');
    await press(SKIPPERS?.name ?? '');
    expect(ticked()).toEqual([BOARD?.name, SKIPPERS?.name]);
    await press('Next');

    await expect.element(page.getByText('2 of 2')).toBeVisible();
    await expect
      .element(button(`${BOARD?.name ?? ''}, ${SKIPPERS?.name ?? ''} Change`))
      .toBeVisible();
    await expect.element(page.getByText('Tap all that’s true.')).not.toBeInTheDocument();
    // Each is read whole before it's said to be true.
    expect(choices()).toEqual([
      `${BERTH.name}${BERTH.scene}`,
      `${LATE.name}${LATE.scene}`,
      'None of these',
    ]);
    // None of them is a way past them, and sits back from them.
    const [scene = '', , none] = [...document.querySelectorAll('[role="group"] button')].map(
      (each) => getComputedStyle(each).color,
    );
    expect(none).not.toBe(scene);
    // Nothing to press but what's true: tapping it is the answer.
    expect(button('Write it').query()).toBeNull();
    expect(done).toEqual([]);
    expect(isOver()).toBe(false);
    await press(/^Two boats, one berth/);
    expect(done).toEqual([
      [
        { prompt: HOW.prompt, tapped: [BOARD, SKIPPERS] },
        { prompt: WHAT.prompt, tapped: [BERTH] },
      ],
    ]);
    expect(isOver()).toBe(true);
  });

  it('asks the step’s own question as the card’s headline after the first', async () => {
    const size = (words: string) =>
      Number.parseFloat(
        getComputedStyle(page.getByText(words, { exact: true }).element()).fontSize,
      );
    show();
    const headline = size(QUESTION);
    expect(size(HOW.prompt)).toBeLessThan(headline);
    await press('Skip');
    expect(size(WHAT.prompt)).toBe(headline);
    expect(size(QUESTION)).toBeLessThan(headline);
  });

  it('comes in from the side they go to, and by itself where they waited for it', async () => {
    const moves = () =>
      Object.entries(moment)
        .filter(([, name]) => document.querySelector(`section .${CSS.escape(name)}`) !== null)
        .map(([name]) => name);
    const { comes } = show({ steps: [HOW], isMore: true });
    expect(moves()).toEqual([]);
    await press(BOARD?.name ?? '');
    await press('Next');
    expect(moves()).toEqual(['onward']);
    comes({ steps: [HOW, WHAT], isMore: false });
    expect(moves()).toEqual(['in', 'onward']);
    await press(/Change$/);
    expect(moves()).toEqual(['back']);
    await press('Next');
    expect(moves()).toEqual(['onward']);
  });

  it('shows the one thing tapped as taken before it’s handed on', async () => {
    await withMotion();
    const { done } = show({ steps: [WHAT] });
    await press(/^The late ferry/);
    expect(document.querySelector('[data-landing]')?.textContent).toContain(LATE.name);
    await expect.poll(() => done).toEqual([[{ prompt: WHAT.prompt, tapped: [LATE] }]]);
  });

  it('is one step where one is enough, with no count', async () => {
    const { done } = show({ steps: [HOW] });
    expect(page.getByText('1 of 1').query()).toBeNull();
    await press(BOARD?.name ?? '');
    await press('Write it');
    expect(done).toEqual([[{ prompt: HOW.prompt, tapped: [BOARD] }]]);
  });

  it('takes a tick off as it’s pressed again, and asks for something where nothing’s given', async () => {
    const { done } = show();
    await press(BOARD?.name ?? '');
    await press(BOARD?.name ?? '');
    expect(ticked()).toEqual([]);
    await press('Next');
    await expect.element(page.getByRole('alert')).toHaveTextContent('Tap one, or write a line.');
    await expect.element(page.getByText('1 of 2')).toBeVisible();
    await press(SKIPPERS?.name ?? '');
    expect(page.getByRole('alert').query()).toBeNull();
    expect(done).toEqual([]);
    // A word of theirs is something too, and it isn't said of the step after.
    await press(SKIPPERS?.name ?? '');
    await press('Next');
    await expect.element(page.getByRole('alert')).toBeVisible();
    await userEvent.type(line(), 'T');
    expect(page.getByRole('alert').query()).toBeNull();
    await userEvent.clear(line());
    await press('Next');
    await expect.element(page.getByRole('alert')).toBeVisible();
    await press('Skip');
    await expect.element(page.getByText('2 of 2')).toBeVisible();
    expect(page.getByRole('alert').query()).toBeNull();
  });

  it('takes their own words at any step, beside what they tapped or in its place', async () => {
    const { done } = show();
    // It's heard as what it answers.
    await expect
      .element(page.getByRole('textbox', { name: `${HOW.prompt} In your own words`, exact: true }))
      .toBeVisible();
    await press(BOARD?.name ?? '');
    await userEvent.type(line(), ' I do the tides myself ');
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText('2 of 2')).toBeVisible();
    await userEvent.type(line(), 'A crane broke');
    await press('Write it');
    expect(done).toEqual([
      [
        { prompt: HOW.prompt, tapped: [BOARD], typed: 'I do the tides myself' },
        { prompt: WHAT.prompt, tapped: [], typed: 'A crane broke' },
      ],
    ]);
  });

  it('has only the line where none of them is it, with the way back to them', async () => {
    const { done } = show({ steps: [WHAT] });
    expect(isOpen()).toBe(false);
    await press('None of these');
    expect(choices()).toEqual([]);
    expect(isOpen()).toBe(true);
    await expect.element(line()).toHaveFocus();
    await press('Show the choices');
    expect(choices()).toHaveLength(3);
    expect(isOpen()).toBe(false);
    await press('None of these');
    await userEvent.type(line(), 'A crane broke');
    await press('Write it');
    expect(done).toEqual([[{ prompt: WHAT.prompt, tapped: [], typed: 'A crane broke' }]]);
  });

  it('has the next step’s choices after one where none was it', async () => {
    const { done } = show({ steps: [WHAT, HOW] });
    await press('None of these');
    await userEvent.type(line(), 'A crane broke');
    await press('Next');
    expect(choices()).toHaveLength(HOW.choices.length);
    await press(BOARD?.name ?? '');
    await press('Write it');
    expect(done).toEqual([
      [
        { prompt: WHAT.prompt, tapped: [], typed: 'A crane broke' },
        { prompt: HOW.prompt, tapped: [BOARD] },
      ],
    ]);
  });

  it('stops listening as what they said is handed on', async () => {
    const { Class, hears } = fakeRecognition();
    const speech = { Class, hearing: { kind: 'device' }, agreed: true, onAgreed: () => undefined };
    const { done } = show({
      steps: [HOW],
      speech: speech as ComponentProps<typeof TapSteps>['speech'],
    });
    await press('Say it');
    hears('The big ones first');
    await expect.element(line()).toHaveValue('The big ones first');
    await press('Write it');
    expect(done).toHaveLength(1);
    hears('The big ones first. And another thing');
    await expect.element(page.getByText(/^Listening/)).not.toBeInTheDocument();
    await expect.element(line()).toHaveValue('The big ones first');
  });

  it('goes back to a step as they left it', async () => {
    const { kept } = show();
    await press(SKIPPERS?.name ?? '');
    await press('Next');
    await press(/Change$/);
    await expect.element(page.getByText('1 of 2')).toBeVisible();
    expect(ticked()).toEqual([SKIPPERS?.name]);
    // The keyboard is on what they'd tapped.
    await expect.element(button(SKIPPERS?.name ?? '')).toHaveFocus();
    expect(kept.at(-1)).toEqual({ given: [{ tapped: [SKIPPERS?.name], typed: '' }], at: 0 });
    root?.unmount();

    show({ steps: [WHAT, HOW] });
    await press(/^The late ferry/);
    await press(/Change$/);
    await expect.element(button(/^The late ferry/)).toHaveFocus();
  });

  it('is kept with what was tapped last, though it’s gone as that’s handed on', async () => {
    const { kept, done } = show({ goes: true });
    await press(BOARD?.name ?? '');
    await press('Next');
    await press(/^The late ferry/);
    expect(done).toHaveLength(1);
    expect(kept.at(-1)).toEqual({
      given: [
        { tapped: [BOARD?.name], typed: '' },
        { tapped: [LATE.name], typed: '' },
      ],
      at: 1,
    });
  });

  it('can be skipped a step at a time, and is theirs to write where nothing was given', async () => {
    const some = show();
    await press(BOARD?.name ?? '');
    await press('Next');
    await press('Skip');
    expect(some.done).toEqual([
      [
        { prompt: HOW.prompt, tapped: [BOARD] },
        { prompt: WHAT.prompt, tapped: [] },
      ],
    ]);
    root?.unmount();

    const none = show();
    // What they'd tapped at a step they skip isn't said.
    await press(BOARD?.name ?? '');
    await press('Skip');
    await expect.element(button(`${HOW.prompt} Answer`)).toBeVisible();
    await press('Skip');
    expect(none.done).toEqual([]);
    expect(none.said).toEqual(['typing']);
  });

  it('has the rarer ways past it in its menu', async () => {
    const { said } = show();
    expect(await inMenu()).toEqual(['I’ll write the answer myself']);
    await fromMenu('I’ll write the answer myself');
    expect(said).toEqual(['typing']);
    expect(isOver()).toBe(true);
    root?.unmount();

    const off: string[] = [];
    show({ notAsked: 'Don’t ask me how I work', onNotAsked: () => off.push('off') });
    expect(await inMenu()).toEqual(['I’ll write the answer myself', 'Don’t ask me how I work']);
    await fromMenu('Don’t ask me how I work');
    expect(off).toEqual(['off']);
  });

  it('says what the form says under its question, at the first step alone', async () => {
    show({ hint: 'A few sentences is fine.' });
    await expect.element(page.getByText('A few sentences is fine.')).toBeVisible();
    await press(BOARD?.name ?? '');
    await press('Next');
    await expect.element(page.getByText('2 of 2')).toBeVisible();
    expect(page.getByText('A few sentences is fine.').query()).toBeNull();
  });

  it('takes the keyboard where asked, and keeps inside a narrow panel, each choice a target tall', async () => {
    await page.viewport(320, 896);
    show({ takeFocus: true });
    await expect.element(page.getByRole('heading', { name: QUESTION })).toHaveFocus();
    const tall = () =>
      [...document.querySelectorAll('[role="group"] button')].map(
        (each) => each.getBoundingClientRect().height,
      );
    for (const height of tall()) expect(height).toBeGreaterThanOrEqual(44);
    await press(BOARD?.name ?? '');
    await press('Next');
    await expect.element(page.getByText('2 of 2')).toBeVisible();
    for (const height of tall()) expect(height).toBeGreaterThanOrEqual(44);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});

describe('a written question their AI is still making ready', () => {
  it('says so, with its line there to write in, and has its choices once they come', async () => {
    const read: string[] = [];
    const { comes } = show({ steps: undefined, onRead: () => read.push('read') });
    await expect.element(page.getByRole('status')).toHaveTextContent(WAITING);
    await expect
      .element(page.getByRole('textbox', { name: `${QUESTION} In your own words`, exact: true }))
      .toBeVisible();
    expect(rows().map(({ height }) => height)).toEqual([44, 44, 44, 44]);
    expect(read).toEqual(['read']);
    comes({ steps: [HOW, WHAT] });
    expect(choices()).toEqual(HOW.choices.map(({ name }) => name));
    expect(page.getByRole('status').query()).toBeNull();
    // Nobody had asked for it, so it takes no keyboard.
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves what they’re writing as it comes, with the choices behind it', async () => {
    const { comes, done } = show({ steps: undefined });
    await userEvent.type(line(), 'The big ones first');
    comes({ steps: [HOW] });
    expect(choices()).toEqual([]);
    expect(page.getByText('Tap all that’s true.').query()).toBeNull();
    await expect.element(line()).toHaveFocus();
    await userEvent.type(line(), ', always');
    await press('Write it');
    expect(done).toEqual([
      [{ prompt: HOW.prompt, tapped: [], typed: 'The big ones first, always' }],
    ]);
  });

  it('is skipped whole, or written from what they typed, before there’s anything to tap', async () => {
    const passed = show({ steps: undefined });
    await press('Skip');
    expect(passed.said).toEqual(['skipped']);
    expect(isOver()).toBe(true);
    root?.unmount();

    const { done, said } = show({ steps: undefined });
    await userEvent.click(line());
    await userEvent.keyboard('{Enter}');
    expect(page.getByRole('alert').query()).toBeNull();
    await userEvent.type(line(), 'The big ones first');
    await press('Write it');
    expect(done).toEqual([[{ prompt: QUESTION, tapped: [], typed: 'The big ones first' }]]);
    expect(said).toEqual([]);
  });

  it('has its first step to tap while the second is on its way, which follows it', async () => {
    const { comes, done } = show({ steps: [HOW], isMore: true });
    await press(BOARD?.name ?? '');
    // Not "Write it": there's more to come.
    await press('Next');
    await expect.element(page.getByRole('status')).toHaveTextContent(NEXT);
    await expect.element(page.getByRole('status')).toHaveFocus();
    await expect.element(button(`${BOARD?.name ?? ''} Change`)).toBeVisible();
    // Room for what comes: fewer, and each with what happened under its name.
    expect(rows().map(({ height }) => height)).toEqual([88, 88, 88]);

    comes({ steps: [HOW, WHAT], isMore: false });
    await expect.element(page.getByText('2 of 2')).toBeVisible();
    // The keyboard goes on to it, as they're waiting for it.
    await expect.element(button(/^Two boats, one berth/)).toHaveFocus();
    expect(done).toEqual([]);
    await press(/^The late ferry/);
    expect(done[0]?.[1]?.tapped).toEqual([LATE]);
  });

  it('keeps what they tapped as the second comes while they’re still at the first', async () => {
    const { comes } = show({ steps: [HOW], isMore: true });
    await press(BOARD?.name ?? '');
    comes({ steps: [HOW, WHAT], isMore: false });
    expect(ticked()).toEqual([BOARD?.name]);
    await expect.element(button(BOARD?.name ?? '')).toHaveFocus();
    await expect.element(page.getByText('1 of 2')).toBeVisible();
  });

  it('is written from the first where no second comes, once', async () => {
    const { comes, done } = show({ steps: [HOW], isMore: true });
    await press(BOARD?.name ?? '');
    await press('Next');
    await expect.element(page.getByRole('status')).toHaveTextContent(NEXT);
    comes({ isMore: false });
    await expect.poll(() => done).toEqual([[{ prompt: HOW.prompt, tapped: [BOARD] }]]);
    // It stays as it was while that's taken up, with nothing to press.
    await expect.element(page.getByRole('status')).toHaveTextContent(NEXT);
    expect(isOver()).toBe(true);
    comes({ isMore: false });
    expect(done).toHaveLength(1);
  });

  it('waits for what they’re writing where no second comes, and says it of the question', async () => {
    const { comes, done } = show({ steps: [HOW], isMore: true });
    await press(BOARD?.name ?? '');
    await press('Next');
    await userEvent.type(line(), 'A crane broke');
    comes({ isMore: false });
    expect(page.getByRole('status').query()).toBeNull();
    await expect.element(line()).toHaveFocus();
    expect(isOpen()).toBe(true);
    expect(done).toEqual([]);
    await press('Write it');
    expect(done).toEqual([
      [
        { prompt: HOW.prompt, tapped: [BOARD] },
        { prompt: QUESTION, tapped: [], typed: 'A crane broke' },
      ],
    ]);
  });

  it('is written from what there is where they pass the second before it comes', async () => {
    const { done } = show({ steps: [HOW], isMore: true });
    await press(BOARD?.name ?? '');
    await press('Next');
    await press('Skip');
    expect(done).toEqual([[{ prompt: HOW.prompt, tapped: [BOARD] }]]);
  });
});

describe('a card of taps they’re back at', () => {
  const begun: BegunSteps = {
    given: [
      { tapped: [BOARD?.name ?? ''], typed: '' },
      { tapped: [BERTH.name], typed: '' },
    ],
    at: 1,
  };

  it('is as they left it, with a way on', async () => {
    const { done } = show({ begun });
    await expect.element(page.getByText('2 of 2')).toBeVisible();
    expect(document.querySelector('[data-picked]')?.textContent).toContain(BERTH.name);
    expect(done).toEqual([]);
    await press('Write it');
    expect(done[0]?.map(({ tapped }) => tapped)).toEqual([[BOARD], [BERTH]]);
  });

  it('takes back what they’d picked where they say none of them is it', async () => {
    const { done } = show({ begun });
    await press('None of these');
    await userEvent.type(line(), 'A crane broke');
    await press('Write it');
    expect(done[0]?.[1]).toEqual({ prompt: WHAT.prompt, tapped: [], typed: 'A crane broke' });
  });

  it('is at its last step where the one they’d gone on to never came, and writes nothing by itself', async () => {
    const { done } = show({ steps: [HOW], begun: { ...begun, given: begun.given.slice(0, 1) } });
    expect(ticked()).toEqual([BOARD?.name]);
    await expect.element(button('Write it')).toBeVisible();
    expect(done).toEqual([]);
  });

  it('says their AI didn’t answer, and asks again from the same taps', async () => {
    const { done } = show({ begun, failed: true });
    await expect.element(page.getByText(/Your AI didn’t answer/)).toBeVisible();
    await press('Write it');
    expect(done).toHaveLength(1);
    root?.unmount();

    // From the steps before it, where they'd skipped the last.
    const skipped = show({ begun: { ...begun, given: begun.given.slice(0, 1) }, failed: true });
    await press('Write it');
    expect(skipped.done).toEqual([
      [
        { prompt: HOW.prompt, tapped: [BOARD] },
        { prompt: WHAT.prompt, tapped: [] },
      ],
    ]);
    root?.unmount();

    // With everything taken off there's nothing to ask with.
    const only = { given: begun.given.slice(0, 1), at: 0 };
    const none = show({ steps: [HOW], begun: only, failed: true });
    await press(BOARD?.name ?? '');
    await press('Write it');
    await expect.element(page.getByText('Tap one, or write a line.')).toBeVisible();
    expect(none.done).toEqual([]);
    root?.unmount();

    // Not at a step there's more after, which asks for something of its own.
    const back = [{ tapped: [], typed: '' }, ...begun.given.slice(1)];
    show({ begun: { given: back, at: 0 }, failed: true });
    await expect.element(page.getByText('1 of 2')).toBeVisible();
    expect(page.getByText(/Your AI didn’t answer/).query()).toBeNull();
    await press('Next');
    await expect.element(page.getByText('Tap one, or write a line.')).toBeVisible();
  });
});
