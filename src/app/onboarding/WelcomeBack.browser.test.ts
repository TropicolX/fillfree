import { type ComponentProps, createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Connection } from '../../ai/connection';
import type { ProviderKind } from '../../ai/providers';
import type { BoardComing } from '../../job-board/coming';
import { withMotion } from '../../ui/browser-test-motion';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Ending } from '../ai-sign-in/way-in';
import { led } from '../ai-sign-in/way-in.fixture';
import { WelcomeBack } from './WelcomeBack';

/* "Welcome back": the form that fills in as a restore's things come, then the way on. */

type Props = ComponentProps<typeof WelcomeBack>;

let root: Root | undefined;

const gone = () => {
  root?.unmount();
  root = undefined;
};

afterEach(async () => {
  gone();
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

const BACK = {
  name: 'Ada',
  restored: { applications: 1204, answers: 0, stories: 9, documents: 3, jobs: 40 },
};

const connection = (id: string, kind: ProviderKind): Connection => ({
  ...{ id, kind, model: 'lark-1' },
  capabilities: { strong: true, structured: true, streaming: true, contextTokens: 32_000 },
});
const GEMINI = connection('gemini', 'gemini');
const CHATGPT = connection('chatgpt', 'chatgpt');
const FREE = connection('openrouter-free', 'openrouter');
const CONNECTIONS = { list: () => Promise.resolve([]), save: () => Promise.resolve() };

/** The longest there is to say of how a sign-in ended. */
const NO_PLAN: Ending = {
  title: 'This account has no Plus or Pro plan.',
  body: 'fillfree can only use a ChatGPT account that has one.',
  code: 'E999',
  ways: [
    {
      ...{ does: 'free', words: 'Use free models' },
      also: 'OpenRouter’s models cost nothing, and may keep what you send.',
    },
    { does: 'account', words: 'Sign in with another account' },
  ],
};

/** So much of the jobs on each shelf here, and of what says how well they fit. */
const told = (shares: Record<string, number>, fit = 0): BoardComing => {
  const jobs: Record<string, number> = { SE: 300, several: 100, US: 500, others: 100, NO: 0 };
  return {
    ...{ jobs: 1000, share: 0, fit },
    shelves: Object.entries(jobs).map(([shelf, its]) => {
      return { shelf, jobs: its, share: shares[shelf] ?? 0 };
    }),
  };
};
const ALL = { SE: 1, several: 1, US: 1, others: 1 };

function show(props: Partial<Props> = {}) {
  const pressed = {
    ...{ onDashboard: vi.fn(), onConnected: vi.fn(), onConnect: vi.fn(), onAgain: vi.fn() },
  };
  root ??= createRoot(document.body.appendChild(document.createElement('div')));
  const now = root;
  flushSync(() => {
    now.render(
      createElement(WelcomeBack, {
        ...{ back: BACK, coming: undefined, connections: CONNECTIONS, ...pressed, ...props },
      }),
    );
  });
  return pressed;
}

/** What each field says, by its name: a screen reader hears no more of it than this. */
const fields = () =>
  page
    .getByRole('list', { name: 'what’s back' })
    .getByRole('listitem')
    .elements()
    .map((field) =>
      [...field.children]
        .filter((one) => one.getAttribute('aria-hidden') === null)
        .map((one) => one.textContent)
        .filter(Boolean)
        .join(': '),
    );
const headline = () => page.getByRole('heading', { level: 1 });
const wayOn = () => page.getByRole('button', { name: 'open the dashboard' });
/** How much of a field is filled, as its drawing has it. */
const filled = (name: string) => {
  const field = page.getByRole('listitem').filter({ hasText: name }).element();
  return Number(getComputedStyle(field).getPropertyValue('--share'));
};

describe('while the jobs come', () => {
  it('counts them, and fills a field for each country, the ones with the most first', async () => {
    const { onDashboard } = show({
      coming: { status: 'coming', told: told({ SE: 0.5, US: 1 }, 0.4) },
    });
    // 500 of the US's and half of Sweden's 300.
    await expect.element(headline()).toHaveTextContent('650 jobs and counting.');
    await expect.element(page.getByRole('heading', { name: 'putting it all back' })).toHaveFocus();
    await expect
      .element(page.getByRole('progressbar', { name: 'open jobs' }))
      .toHaveAttribute('aria-valuenow', '65');
    await expect
      .element(page.getByRole('progressbar', { name: 'open jobs' }))
      .toHaveAttribute('aria-valuetext', '650 of 1,000');
    await expect
      .element(page.getByText(/^your backup is restored, Ada\. now all 1,000 open jobs, /))
      .toBeVisible();
    // What the backup had is in, but for its own jobs, which the board's are beside.
    expect(fields()).toEqual([
      'Applications: 1,204',
      'Stories: 9',
      'Documents: 3',
      'Best fit: coming',
      'United States: 500',
      'Sweden: coming',
      'Several countries: coming',
      'Everywhere else: coming',
    ]);
    expect(filled('Applications')).toBe(1);
    expect(filled('Sweden')).toBe(0.5);
    // There's no way on yet, by the keyboard either.
    await expect.element(wayOn()).not.toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(onDashboard).not.toHaveBeenCalled();
  });

  it('says so before it’s known how many there are', async () => {
    show({ coming: { status: 'coming', told: undefined } });
    await expect.element(headline()).toHaveTextContent('putting it all back.');
    await expect.element(page.getByText(/ now every open job, so they’re there /)).toBeVisible();
    expect(fields()).toEqual(['Applications: 1,204', 'Stories: 9', 'Documents: 3']);
  });

  it('has none to count on a board with no jobs', async () => {
    const none = { jobs: 0, share: 0.9, fit: 0, shelves: [] };
    show({ coming: { status: 'coming', told: none } });
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect.element(headline()).toHaveTextContent('putting it all back.');
    show({ coming: { status: 'here', told: none } });
    await expect.element(headline()).toHaveTextContent('welcome back.');
  });

  it('says what’s left once they’re all here and the list of them isn’t', async () => {
    show({ coming: { status: 'coming', told: told(ALL, 1) } });
    await expect.element(headline()).toHaveTextContent('1,000 jobs, all here.');
    await expect
      .element(page.getByText('last thing: putting the ones that fit you best first.'))
      .toBeVisible();
    // Not all of it till the list is made.
    expect(filled('Best fit')).toBeLessThan(1);
    expect(fields()).toContain('Best fit: coming');
    await expect.element(wayOn()).not.toBeInTheDocument();
  });

  it('has a way in without them after a while', async () => {
    const { onDashboard } = show({
      coming: { status: 'coming', told: told({ US: 0.1 }) },
      late: 300,
    });
    await expect.element(page.getByText(/ you only wait for them once\.$/)).toBeVisible();
    await page.getByRole('button', { name: 'go in now' }).click();
    expect(onDashboard).toHaveBeenCalledOnce();
    // What's here of how many, and that the rest doesn't need them there.
    await expect
      .element(
        page.getByText(
          'this is taking a while. 50 of 1,000 jobs are here, and the rest can come while you look around.',
        ),
      )
      .toBeVisible();
    await expect.element(headline()).toHaveTextContent('50 jobs and counting.');
  });
});

describe('once it’s over', () => {
  it('is welcomed back, every field filled, and Enter goes on', async () => {
    // The last that was told can be from just before they all were.
    const { onDashboard } = show({
      coming: { status: 'here', told: told({ ...ALL, SE: 0.99 }, 0.9) },
    });
    await expect.element(page.getByRole('heading', { name: 'welcome back.' })).toHaveFocus();
    await expect
      .element(
        page.getByText('it’s all here, Ada, with every open job. pick up where you left off.'),
      )
      .toBeVisible();
    await expect.element(page.getByRole('status')).toHaveTextContent('every open job is here.');
    await expect.element(page.getByRole('progressbar')).not.toBeInTheDocument();
    expect(fields()).toContain('Best fit: sorted');
    expect(fields()).toContain('Sweden: 300');
    expect(filled('Best fit')).toBe(1);
    await userEvent.keyboard('{Enter}');
    expect(onDashboard).toHaveBeenCalledOnce();
  });

  it('says an AI is signed out: its field stays empty, and both ways connect it again', async () => {
    const back = { ...BACK, signedOut: GEMINI };
    // While the jobs come it only says so: leaving then would be to half a list of them.
    show({ back, coming: { status: 'coming', told: told({ US: 1 }) } });
    await expect.element(headline()).toHaveTextContent('500 jobs and counting.');
    expect(fields()).toContain('Your AI: signed out');
    await expect.element(page.getByRole('button')).not.toBeInTheDocument();

    const { onConnect } = show({ back, coming: { status: 'here', told: told(ALL, 1) } });
    await expect.element(headline()).toHaveTextContent('welcome back.');
    expect(fields()).toContain('Your AI: signed out');
    expect(filled('Your AI')).toBe(0);
    await expect
      .element(
        page.getByText(/^you’re signed out of your ai\. backups never hold keys or sign-ins\. /),
      )
      .toBeVisible();
    await page.getByRole('button', { name: 'connect it again' }).click();
    await page.getByRole('button', { name: 'connect your ai again' }).click();
    expect(onConnect).toHaveBeenCalledTimes(2);
  });

  describe('with an AI that’s signed in to', () => {
    const HERE = { status: 'here', told: told(ALL, 1) } as const;
    const back = { ...BACK, signedOut: CHATGPT };
    const plan = led(CHATGPT);
    const free = led(FREE);
    const ways = { wayBack: () => plan.way, freeWay: () => free.way };
    const button = (name: string) => page.getByRole('button', { name });
    const names = () =>
      page
        .getByRole('button')
        .elements()
        .map((each) => each.textContent);

    it('follows signing in again from here, its field filling a step at a time', async () => {
      const { onConnected, onConnect, onDashboard } = show({ back, coming: HERE, ...ways });
      await button('Continue with ChatGPT').click();
      await expect.element(page.getByText('Sign in on their page').first()).toBeVisible();
      await expect.element(button('Stop')).toHaveFocus();
      expect(names()).toEqual(['Stop']);
      expect(fields()).toContain('Your AI: coming');
      expect(filled('Your AI')).toBe(0);
      // Nothing goes on by the keyboard while they're signing in.
      headline().element().focus();
      await userEvent.keyboard('{Enter}');
      expect(onDashboard).not.toHaveBeenCalled();
      plan.at(1, { small: 'Signed in as ada@example.com.' });
      await expect.poll(() => filled('Your AI')).toBeCloseTo(1 / 3);
      plan.at(2);
      await expect.poll(() => filled('Your AI')).toBeCloseTo(2 / 3);
      plan.finish();
      await expect.poll(() => filled('Your AI')).toBe(1);
      expect(fields()).toContain('Your AI: ChatGPT');
      await expect.element(page.getByRole('status')).toHaveTextContent('chatgpt is connected.');
      expect(onConnected).toHaveBeenCalledExactlyOnceWith({ connection: CHATGPT });
      await expect.element(wayOn()).toBeVisible();
      await expect.element(page.getByText(/signed out/)).not.toBeInTheDocument();
      expect(onConnect).not.toHaveBeenCalled();
    });

    it('says how it ended, with the free models where there’s no plan, and the way in', async () => {
      const { onConnected, onDashboard } = show({ back, coming: HERE, ...ways });
      await button('connect your ai again').click();
      plan.fail({
        ...{ title: 'This account has no plan.', body: 'It needs one.', code: 'E999' },
        ways: [
          { does: 'free', words: 'Use free models' },
          { does: 'account', words: 'Sign in with another account' },
        ],
      });
      await expect.element(button('Use free models')).toHaveFocus();
      expect(fields()).toContain('Your AI: signed out');
      const title = page.getByRole('main').getByText('This account has no plan.').first().element();
      // In lower case, as every word on the page is, but for its code.
      expect(getComputedStyle(title).textTransform).toBe('lowercase');
      const code = page.getByRole('link', { name: 'report it' }).element().parentElement;
      expect(code).toHaveTextContent('E999 · report it');
      expect(getComputedStyle(code ?? title).textTransform).toBe('none');
      await button('Open the dashboard').click();
      expect(onDashboard).toHaveBeenCalledOnce();
      await button('Use free models').click();
      free.at(1);
      await expect.poll(() => filled('Your AI')).toBeCloseTo(1 / 3);
      free.finish();
      await expect.poll(fields).toContain('Your AI: OpenRouter');
      expect(onConnected).toHaveBeenCalledExactlyOnceWith({ connection: FREE });
    });

    it('tries the free models again once they’re what it’s about, not ChatGPT', async () => {
      const [theirs, instead] = [led(CHATGPT), led(FREE)];
      show({
        ...{ back, coming: HERE },
        ...{ wayBack: () => theirs.way, freeWay: () => instead.way },
      });
      await button('Continue with ChatGPT').click();
      theirs.fail(NO_PLAN);
      await button('Use free models').click();
      instead.fail({ ...NO_PLAN, ways: [{ does: 'again', words: 'Try again' }] });
      await button('Try again').click();
      await expect.poll(() => instead.tries.length).toBe(2);
      await button('Stop').click();
      await button('connect it again').click();
      await expect.poll(() => instead.tries.length).toBe(3);
      expect(theirs.tries).toHaveLength(1);
    });

    it('is still connected after a try at one that couldn’t answer is stopped', async () => {
      const theirs = led(CHATGPT);
      show({ back, coming: HERE, wayBack: () => theirs.way });
      await button('Continue with ChatGPT').click();
      theirs.finish({ ...NO_PLAN, ways: [{ does: 'again', words: 'Try now' }] });
      await button('Try now').click();
      await button('Stop').click();
      await expect.element(wayOn()).toBeVisible();
      expect(fields()).toContain('Your AI: ChatGPT');
      await expect.element(page.getByText(/signed out/)).not.toBeInTheDocument();
    });

    it('puts away that the jobs couldn’t be had while it’s followed, and says so again after', async () => {
      show({ back, coming: { status: 'failed', told: undefined }, ...ways });
      const problem = page.getByText(/^the job board couldn’t be reached\. /);
      await expect.element(problem).toBeVisible();
      await button('Continue with ChatGPT').click();
      await expect.element(button('Stop')).toBeVisible();
      await expect.element(problem).not.toBeInTheDocument();
      await button('Stop').click();
      await expect.element(problem).toBeVisible();
    });

    it('is signed out again once they stop it', async () => {
      show({ back, coming: HERE, ...ways });
      await button('Continue with ChatGPT').click();
      await button('Stop').click();
      await expect.element(button('Continue with ChatGPT')).toBeVisible();
      expect(fields()).toContain('Your AI: signed out');
      // What they pressed has gone, so the keyboard's on the way on.
      await expect.element(wayOn()).toHaveFocus();
    });
  });

  it('says nothing of an AI where there’s none to connect', async () => {
    show({ coming: { status: 'here', told: told(ALL, 1) } });
    await expect.element(wayOn()).toBeVisible();
    await expect.element(page.getByText(/signed out/)).not.toBeInTheDocument();
  });

  it('says the jobs couldn’t be had, with a way to ask again beside the way on', async () => {
    const { onAgain, onDashboard } = show({ coming: { status: 'failed', told: undefined } });
    await expect.element(headline()).toHaveTextContent('welcome back.');
    await expect.element(page.getByText('your backup is restored, Ada.')).toBeVisible();
    await expect.element(page.getByText(/^the job board couldn’t be reached\. /)).toBeVisible();
    await expect.element(page.getByRole('status')).toHaveTextContent('');
    await page.getByRole('button', { name: 'try again' }).click();
    expect(onAgain).toHaveBeenCalledOnce();
    await wayOn().click();
    expect(onDashboard).toHaveBeenCalledOnce();
  });

  it('gives the keyboard to the headline as “try again” goes with its press', async () => {
    show({ coming: { status: 'failed', told: undefined } });
    const again = page.getByRole('button', { name: 'try again' });
    await expect.element(again).toBeVisible();
    again.element().focus();
    show({ coming: { status: 'coming', told: undefined } });
    await expect.element(again).not.toBeInTheDocument();
    await expect.element(headline()).toHaveFocus();
  });

  it('is that from the start with the board off, the backup’s own jobs counted', async () => {
    show({ back: { ...BACK, name: '' } });
    await expect.element(headline()).toHaveTextContent('welcome back.');
    await expect
      .element(page.getByText('it’s all here. pick up where you left off.'))
      .toBeVisible();
    expect(fields()).toEqual(['Applications: 1,204', 'Stories: 9', 'Documents: 3', 'Jobs: 40']);
  });
});

it('keeps the form where it is as the headline and the words beside it change', async () => {
  const back = { ...BACK, signedOut: GEMINI };
  const top = () =>
    page.getByRole('list', { name: 'what’s back' }).element().getBoundingClientRect().top;
  for (const [width, height] of [
    [1440, 900],
    [1440, 720],
    [1160, 900],
    [1159, 800],
    [900, 1000],
    [1024, 768],
    [414, 896],
  ] as const) {
    await page.viewport(width, height);
    show({ back, coming: { status: 'coming', told: undefined } });
    await expect.element(headline()).toHaveTextContent('putting it all back.');
    const before = top();
    show({ back, coming: { status: 'coming', told: told({ US: 0.5 }) } });
    await expect.element(headline()).toMatchTextContent(/ jobs and counting\.$/);
    expect(top(), `counting at ${String(width)}`).toBe(before);
    show({ back, coming: { status: 'coming', told: told(ALL) } });
    await expect.element(headline()).toMatchTextContent(/ jobs, all here\.$/);
    expect(top(), `all here at ${String(width)}`).toBe(before);
    show({ back, coming: { status: 'coming', told: told({ US: 1 }) }, late: 0 });
    await expect.element(page.getByRole('button', { name: 'go in now' })).toBeVisible();
    expect(top(), `late at ${String(width)}`).toBe(before);
    show({ back, coming: { status: 'here', told: told(ALL, 1) } });
    await expect.element(headline()).toHaveTextContent('welcome back.');
    expect(top(), `over at ${String(width)}`).toBe(before);
    const plan = led(CHATGPT);
    const signing = { back: { ...back, signedOut: CHATGPT }, wayBack: () => plan.way };
    gone();
    show({ ...signing, coming: { status: 'here', told: told(ALL, 1) } });
    await page.getByRole('button', { name: 'Continue with ChatGPT' }).click();
    plan.at(0, { small: 'It’s in the next tab. This page carries on when you’re done.' });
    plan.tab(() => undefined);
    await expect.element(page.getByRole('button', { name: 'Show me the tab' })).toBeVisible();
    expect(top(), `signing in at ${String(width)}`).toBe(before);
    plan.fail(NO_PLAN);
    await expect.element(page.getByRole('button', { name: 'Use free models' })).toBeVisible();
    expect(top(), `with no plan at ${String(width)}`).toBe(before);
    gone();
  }
});

it('has room for each field’s words, the longest there are, two to a line on a phone', async () => {
  const jobs = {
    US: 12_815_470,
    several: 3_627_360,
    others: 2_597_620,
    GB: 1_566_190,
    CH: 409_780,
  };
  const shelves = Object.entries(jobs).map(([shelf, its]) => ({ shelf, jobs: its, share: 1 }));
  const back = { ...BACK, signedOut: GEMINI };
  show({ back, coming: { status: 'here', told: { jobs: 1, share: 1, fit: 1, shelves } } });
  await expect.element(headline()).toHaveTextContent('welcome back.');
  for (const [width, inLine] of [
    [1440, 7],
    [1024, 5],
    [414, 2],
  ] as const) {
    await page.viewport(width, 900);
    const all = page.getByRole('list', { name: 'what’s back' }).getByRole('listitem').elements();
    const [top] = all.map((field) => field.getBoundingClientRect().top);
    expect(all.filter((field) => field.getBoundingClientRect().top === top)).toHaveLength(inLine);
    const drawn = all.flatMap((field) => [...field.querySelectorAll('[aria-hidden] span')]);
    expect(drawn).toHaveLength(18);
    expect(drawn.filter((words) => words.scrollWidth > words.clientWidth)).toEqual([]);
  }
});

it('fills what was in the backup a field after another, its caret at the fill’s end', async () => {
  await withMotion();
  show({ coming: { status: 'coming', told: undefined } });
  const all = page.getByRole('list', { name: 'what’s back' }).getByRole('listitem').elements();
  /** How far each field's fill and its caret are, of its width. */
  const drawn = () =>
    all.map((field) => {
      const [fill, caret] = field.querySelectorAll('[aria-hidden]');
      const cut = /inset\(0(?:px)? ([\d.]+)%/.exec(getComputedStyle(fill ?? field).clipPath)?.[1];
      const at = new DOMMatrix(getComputedStyle(caret ?? field).transform).e;
      return { fill: 1 - Number(cut ?? 0) / 100, caret: (at - 4) / field.clientWidth };
    });
  await vi.waitFor(
    () => {
      const [first, second, third] = drawn().map(({ fill }) => fill);
      expect(first).toBeGreaterThan(0.6);
      expect(second).toBeLessThan(first ?? 0);
      expect(third).toBeLessThan(second ?? 0);
      expect(third).toBeGreaterThan(0.01);
    },
    { interval: 10 },
  );
  for (const { fill, caret } of drawn()) expect(caret).toBeCloseTo(fill, 2);
  // Whole, with the caret gone out of it.
  await expect.poll(() => drawn().map(({ fill }) => fill)).toEqual([1, 1, 1]);
  expect(drawn().every(({ caret }) => caret >= 1)).toBe(true);
});

it('counts up to what has come as one movement: never back, nor at once, nor slowly to its end', async () => {
  await withMotion();
  const seen: { at: number; count: number }[] = [];
  const watch = new MutationObserver(() => {
    const said = /^([\d,]+)/.exec(document.querySelector('h1')?.textContent ?? '')?.[1];
    if (said === undefined) return;
    seen.push({ at: performance.now() - started, count: Number(said.replaceAll(',', '')) });
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  const started = performance.now();
  show({ coming: { status: 'coming', told: told({ US: 1 }) } });
  // It slows as it gets to what has come, so what comes next only takes it on.
  await vi.waitFor(
    () => {
      expect(seen.at(-1)?.count).toBeGreaterThanOrEqual(490);
    },
    { timeout: 4000 },
  );
  expect(seen.at(-1)?.at).toBeGreaterThan(1300);
  // Told of less, as a refresh that starts again is, it stays.
  show({ coming: { status: 'coming', told: told({}) } });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const ending = performance.now();
  show({ coming: { status: 'here', told: told(ALL, 1) } });
  await expect.element(headline()).toHaveTextContent('welcome back.');
  const took = performance.now() - ending;
  watch.disconnect();
  const counts = seen.map(({ count }) => count);
  expect(counts).toEqual([...counts].sort((one, other) => one - other));
  expect(new Set(counts).size).toBeGreaterThan(20);
  // All 1,000 take 1.6 seconds at the fastest, and the last of them no more than one.
  for (const { at, count } of seen) expect(count).toBeLessThanOrEqual((at / 1600) * 1000 + 1);
  expect(took).toBeLessThan(2600);
});
