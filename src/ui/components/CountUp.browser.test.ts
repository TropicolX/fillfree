import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { withMotion } from '../browser-test-motion';
import { CountUp } from './CountUp';

/*
 * A number rolling up, timed by the motion tokens as a built stylesheet writes them: in seconds
 * (".9s"), where the source says "900ms".
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  document.documentElement.style.removeProperty('--moment-count');
  document.documentElement.style.removeProperty('--moment-stagger');
});

const pause = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

describe('a number rolling up', () => {
  it('takes the count’s time when its tokens are in seconds', async () => {
    await withMotion();
    document.documentElement.style.setProperty('--moment-count', '.9s');
    document.documentElement.style.setProperty('--moment-stagger', '.1s');
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    flushSync(() => {
      shown.render(createElement(CountUp, { to: 40, play: true, startAt: 0 }));
    });
    await pause(250);
    // A quarter of the way in, it's still rolling.
    const midway = Number(host.textContent);
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(40);
    await expect.poll(() => host.textContent, { timeout: 2000 }).toBe('40');
  });

  it('says the noun for the number it shows, each step of the way', async () => {
    await withMotion();
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    // Every state it's drawn in, as it rolls to 2: "1 roles" read wrong for a quarter second.
    const seen: string[] = [];
    new MutationObserver(() => {
      seen.push(host.textContent);
    }).observe(host, { subtree: true, childList: true, characterData: true });
    flushSync(() => {
      shown.render(
        createElement(CountUp, {
          to: 2,
          play: true,
          startAt: 0,
          noun: (count: number) => (count === 1 ? 'role' : 'roles'),
        }),
      );
    });
    await expect.poll(() => host.textContent, { timeout: 2000 }).toBe('2 roles');
    expect(seen).toContain('1 role');
    expect(seen.filter((words) => words === '1 roles')).toEqual([]);
  });

  it('gives the number shown to words set apart from it, each step of the way', async () => {
    await withMotion();
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    // As practice done sets them: the number, and its words on a line of their own.
    const seen: string[] = [];
    new MutationObserver(() => {
      seen.push(host.textContent);
    }).observe(host, { subtree: true, childList: true, characterData: true });
    flushSync(() => {
      shown.render(
        createElement(CountUp, {
          to: 2,
          play: true,
          startAt: 0,
          children: (count: number, number: ReactNode) =>
            createElement(
              'span',
              null,
              number,
              createElement('span', null, count === 1 ? ' field filled' : ' fields filled'),
            ),
        }),
      );
    });
    await expect.poll(() => host.textContent, { timeout: 2000 }).toBe('2 fields filled');
    expect(seen).toContain('1 field filled');
    expect(seen.filter((words) => words === '1 fields filled')).toEqual([]);
  });

  it('is there at once for a count of 0 or 1, with nothing to count through', () => {
    // Rolling, "1 degree" read "0 degree", the noun said for the count under a number on its way.
    for (const to of [0, 1]) {
      const host = document.createElement('div');
      document.body.append(host);
      const shown = createRoot(host);
      flushSync(() => {
        shown.render(createElement(CountUp, { to, play: true, startAt: 0 }));
      });
      expect(host.textContent).toBe(String(to));
      shown.unmount();
    }
  });
});
