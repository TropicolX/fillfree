import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { ThemePreference } from '../../ui/theme';
import type { Live } from '../live';
import type { SettingsPart } from '../router';
import { ThemeProvider } from '../theme';
import { PartTiles } from './PartTiles';
import type { AiStanding, Standing } from './standing';

/* Settings' parts, a tile each, on their own over how things stand. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** Something kept read, and changed by hand. */
function kept<T>(value: T): Live<T> & { say: (next: T) => void } {
  let now = value;
  const listeners = new Set<() => void>();
  return {
    value: () => now,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    say: (next) => {
      now = next;
      flushSync(() => {
        for (const each of listeners) each();
      });
    },
  };
}

type Said = { [K in keyof Standing]?: ReturnType<Standing[K]['value']> };

function show(
  said: Said = {},
  {
    shown = 'ai',
    theme = 'light',
    width = 1000,
  }: { shown?: SettingsPart; theme?: ThemePreference; width?: number } = {},
) {
  const standing = {
    ai: kept(said.ai),
    mode: kept(said.mode),
    jobs: kept(said.jobs),
    totals: kept(said.totals),
  };
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  host.style.containerType = 'inline-size';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(ThemeProvider, {
        initial: theme,
        settings: { set: () => Promise.resolve() },
        children: createElement(PartTiles, { shown, standing }),
      }),
    );
  });
  return standing;
}

/** Jobs from these places on the job board, with an employer of their own in the feed. */
const from = (...places: string[]) => ({ places, employers: 1 });
const tile = (name: string) => page.getByRole('link', { name: new RegExp(`^${name}( |$)`, 'u') });
const using = (name: string): AiStanding => ({ is: 'in-use', name });
const NAMES = ['Your AI', 'Applying', 'Jobs and reminders', 'Privacy and data', 'Look and help'];
const facts = () =>
  NAMES.map((name) => tile(name).element().querySelector(':scope > :nth-child(2)')?.textContent);
const boxes = () => NAMES.map((name) => tile(name).element().getBoundingClientRect());

describe('Settings’ parts', () => {
  it('has a tile for each, with how it stands now, at an address of its own', async () => {
    show({
      ai: using('Your OpenAI key'),
      mode: 'review-every-step',
      jobs: from('everywhere'),
      totals: false,
    });
    expect(facts()).toEqual([
      'Your OpenAI key',
      'Asks before each step',
      'All countries',
      'Anonymous totals off',
      'Light',
    ]);
    expect(NAMES.map((name) => tile(name).element().getAttribute('href'))).toEqual([
      '#/settings',
      '#/settings/applying',
      '#/settings/jobs',
      '#/settings/privacy',
      '#/settings/look',
    ]);
    // Everything it shows is its name: the part's, and after it how it stands.
    await expect.element(tile('Applying')).toHaveAccessibleName('Applying Asks before each step');
    // An AI's connected, so nothing's next.
    expect(page.getByText('Next').query()).toBeNull();
  });

  it('says the others the way they’re chosen, and follows each as it changes', () => {
    const standing = show(
      { ai: using('Ollama'), mode: 'review-before-submit', jobs: from('SE', 'DE'), totals: true },
      { theme: 'system' },
    );
    expect(facts()).toEqual([
      'Ollama',
      'Stops before submitting',
      '2 countries',
      'Anonymous totals on',
      'Same as your computer',
    ]);
    standing.mode.say('auto-submit');
    standing.jobs.say(from('SE'));
    standing.totals.say(false);
    expect(facts().slice(1, 4)).toEqual(['Submits for you', 'Sweden', 'Anonymous totals off']);
  });

  it.each([
    [['everywhere', 'but:unsaid'], 'All countries'],
    [['everywhere', 'but:DE'], 'All but one country'],
    [['everywhere', 'but:DE', 'but:unsaid', 'but:US'], 'All but 2 countries'],
    [['SE', 'unsaid'], 'Sweden'],
    [['unsaid'], 'Places they don’t name'],
  ])('says where the jobs from %j are', (places, words) => {
    show({ jobs: from(...places) });
    expect(facts()[2]).toBe(words);
  });

  it('says how many employers the feed reads where the job board is off', () => {
    const standing = show({ jobs: { places: [], employers: 1200 } });
    expect(facts()[2]).toBe('1,200 employers');
    standing.jobs.say({ places: [], employers: 1 });
    expect(facts()[2]).toBe('1 employer');
    standing.jobs.say({ places: [], employers: 0 });
    expect(facts()[2]).toBe('No employers yet');
  });

  it('marks the part shown, and only that', () => {
    show({ ai: using('Ollama') }, { shown: 'privacy' });
    const current = NAMES.filter((name) => tile(name).element().hasAttribute('aria-current'));
    expect(current).toEqual(['Privacy and data']);
    const filled = (name: string) => getComputedStyle(tile(name).element()).backgroundColor;
    expect(filled('Privacy and data')).not.toBe(filled('Applying'));
  });

  it('marks “Your AI” as next while none is connected, whichever part is shown', async () => {
    const standing = show({ ai: { is: 'none' } }, { shown: 'look' });
    await expect.element(tile('Your AI')).toHaveAccessibleName('Your AI Not connected yet Next');
    expect(page.getByText('Next').query()).not.toBeNull();
    standing.ai.say(using('Your Gemini key'));
    expect(page.getByText('Next').query()).toBeNull();
    await expect.element(tile('Your AI')).toHaveAccessibleName('Your AI Your Gemini key');
  });

  it('says theirs is signed out, and marks it as next till one of theirs is back', async () => {
    const standing = show({ ai: { is: 'signed-out' } }, { shown: 'privacy' });
    await expect.element(tile('Your AI')).toHaveAccessibleName('Your AI Signed out Next');
    standing.ai.say(using('Your Gemini key'));
    await expect.element(tile('Your AI')).toHaveAccessibleName('Your AI Your Gemini key');
  });

  // In a row the tiles are as tall as the tallest, whose line is there; "Your AI" has a row of its
  // own at 700px.
  it.each([1000, 700])('keeps a line’s place while it’s being read, %ipx wide', (width) => {
    const standing = show({}, { width });
    expect(facts().slice(0, 4)).toEqual(['', '', '', '']);
    // Not yet known isn't not connected.
    expect(page.getByText('Next').query()).toBeNull();
    const before = boxes().map(({ top, height }) => [top, height]);
    standing.ai.say(using('Ollama'));
    standing.mode.say('auto-submit');
    standing.jobs.say(from('everywhere'));
    standing.totals.say(true);
    expect(boxes().map(({ top, height }) => [top, height])).toEqual(before);
  });

  it('has all five in a row where there’s room, then the first over two pairs, then one a row', async () => {
    await page.viewport(1100, 800);
    onTestFinished(() => page.viewport(414, 896));
    const rows = () => {
      const tops = boxes().map(({ top }) => Math.round(top));
      return [...new Set(tops)].map((top) => tops.filter((each) => each === top).length);
    };
    const at = (width: number) => {
      root?.unmount();
      document.body.replaceChildren();
      show(
        { ai: { is: 'none' }, mode: 'auto-submit', jobs: from('everywhere'), totals: true },
        { width },
      );
      const all = boxes();
      const right = Math.max(...all.map((box) => box.right));
      // No hole at the end of a row, and none of it past its edge.
      expect(all[0]?.left).toBe(all[rows()[0] === 5 ? 0 : 1]?.left);
      expect(right).toBeLessThanOrEqual(
        width + (document.body.getBoundingClientRect().left || 0) + 1,
      );
      return rows();
    };
    expect(at(1000)).toEqual([5]);
    expect(at(916)).toEqual([5]);
    expect(at(700)).toEqual([1, 2, 2]);
    expect(at(320)).toEqual([1, 1, 1, 1, 1]);
  });
});
