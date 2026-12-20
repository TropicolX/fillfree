import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { FinishSetup } from './FinishSetup';

/*
 * "Finish setting up" on the dashboard (DESIGN 7, "Finish setting up" on the Jobs page): how far
 * setup has come, the step to do next, and the others after it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type Settings = Parameters<typeof FinishSetup>[0]['settings'];

/** Setup left at a step, with those done, and finished or not. */
const leftAt = (step: string | null, done: readonly string[], completed: number | null = null) =>
  ({
    get: (key: string) =>
      Promise.resolve(
        key === 'onboardingStep'
          ? step
          : key === 'onboardingDone'
            ? done
            : key === 'onboardingCompletedAt'
              ? completed
              : null,
      ),
  }) as unknown as Settings;

/** The box, as wide as the Jobs page's list at 1280, or as `width` says. */
function shown(settings: Settings, width = 966) {
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(FinishSetup, { settings }));
  });
}

const region = () => page.getByRole('region', { name: 'Finish setting up' });

/** Where each link in the box goes: the step its address names. */
const stepsLinked = () =>
  region()
    .getByRole('link')
    .elements()
    .map((link) => [
      link.textContent,
      new URL(link.getAttribute('href') ?? '', location.href).hash,
    ]);

describe('“Finish setting up” on the dashboard', () => {
  it('says how far setup has come, the step to do next first, then the others in order', async () => {
    shown(leftAt('profile', ['resume', 'ai']));
    await expect.element(region()).toBeVisible();
    await expect.element(region().getByText('2 of 6 done')).toBeVisible();
    const states = [...region().element().querySelectorAll('[data-state]')].map((each) =>
      each.getAttribute('data-state'),
    );
    // The bar counts what's done; the step to do next is the button under it, not a segment.
    expect(states).toEqual(['done', 'done', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);

    expect(stepsLinked()).toEqual([
      ['Check your profile', '#/profile'],
      ['Answer once', '#/answers'],
      ['Pin it', '#/pin'],
      ['Practice run', '#/practice'],
    ]);
    // The next one is the button, a full target; the rest are links in a line after "Then".
    const next = region().getByRole('link', { name: 'Check your profile' }).element();
    expect(next.getBoundingClientRect().height).toBe(44);
    expect(region().getByText(/^Then/u).element().textContent).toBe(
      'Then Answer once, Pin it and Practice run',
    );
  });

  it('picks up at the next step not finished, and with one step left is that step alone', async () => {
    shown(leftAt('ai', ['resume', 'ai', 'profile', 'answers', 'practice']));
    await expect.element(region().getByText('5 of 6 done')).toBeVisible();
    expect(stepsLinked()).toEqual([['Pin fillfree', '#/pin']]);
    expect(region().getByText(/^Then/u).elements()).toHaveLength(0);
  });

  it('with none done says how much there is, and starts at the resume', async () => {
    shown(leftAt(null, []));
    await expect.element(region().getByText('6 steps, a couple of minutes')).toBeVisible();
    expect(stepsLinked()[0]).toEqual(['Add your resume', '#/resume']);
    expect(stepsLinked()).toHaveLength(6);
  });

  it('wraps the others under the button when narrow, every word kept', async () => {
    shown(leftAt('profile', ['resume', 'ai']), 320);
    await expect.element(region().getByText(/^Then/u)).toBeVisible();
    const next = region().getByRole('link', { name: 'Check your profile' }).element();
    const then = region().getByText(/^Then/u).element();
    expect(then.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      next.getBoundingClientRect().bottom,
    );
    const box = region().element();
    expect(box.scrollWidth).toBe(box.clientWidth);
  });

  it('isn’t there once onboarding is done', async () => {
    shown(leftAt('set', ['resume'], 1));
    await new Promise((done) => setTimeout(done, 50));
    expect(document.body.textContent).toBe('');
  });
});
