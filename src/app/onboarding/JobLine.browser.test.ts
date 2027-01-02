import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { withMotion } from '../../ui/browser-test-motion';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { JobLine } from './JobLine';

let root: Root;
let host: HTMLElement;

const draw = (isGoing: boolean) => {
  flushSync(() => {
    root.render(createElement(JobLine, { isGoing }));
  });
};

/** How many of the front job's fields have been begun, and how many are filled. */
const fields = () => {
  const begun = [...host.querySelectorAll('[data-is]')].map((each) => each.getAttribute('data-is'));
  return { begun: begun.length, filled: begun.filter((is) => is === 'filled').length };
};
const pause = page.getByRole('button', { name: 'Pause the jobs' });
const after = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(async () => {
  await page.viewport(1_280, 900);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  root.unmount();
  host.remove();
  await page.viewport(414, 896);
});

describe('the welcome’s line of jobs', () => {
  it('fills the one in front, stops where it is at a press, and goes on at the next', async () => {
    await withMotion();
    draw(true);
    await expect.poll(() => fields().begun, { timeout: 3000 }).toBeGreaterThan(0);

    await pause.click();
    await expect.element(pause).toHaveAttribute('aria-pressed', 'true');
    // The field being filled is let finish.
    await after(700);
    const held = fields();
    expect(held.begun).toBeLessThan(5);
    expect(held.filled).toBe(held.begun - 1);
    await after(1200);
    expect(fields()).toEqual(held);

    await pause.click();
    await expect.poll(() => fields().begun, { timeout: 3000 }).toBeGreaterThan(held.begun);
  });

  it('stands still with reduced motion, with nothing to pause', async () => {
    draw(true);
    await after(1000);
    expect(fields().begun).toBe(0);
    await expect.element(pause).not.toBeInTheDocument();
  });

  it('has nothing to pause while something else is what moves', async () => {
    await withMotion();
    draw(false);
    await after(1000);
    expect(fields().begun).toBe(0);
    await expect.element(pause).not.toBeInTheDocument();
  });
});
