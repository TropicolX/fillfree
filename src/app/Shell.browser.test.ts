import { createElement, useContext, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { ErrorCode, ShownAt } from '../errors/Failure';
import { expectReportIt } from '../errors/report-it.fixture';
import type { NewJobs } from './new-jobs';
import { ROUTES, type Route } from './router';
import { Shell } from './Shell';

/* The dashboard's rail, with the feed's new jobs counted beside "Jobs" (SPEC 4.3). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

/** New jobs as the rail hears of them: a count to set, and how often it was told they're seen. */
function counting(start: number) {
  let count = start;
  const listeners = new Set<() => void>();
  let seen = 0;
  const fresh: NewJobs = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    count: () => count,
    seen: () => {
      seen += 1;
      count = 0;
      for (const each of listeners) each();
    },
  };
  const set = (next: number) => {
    count = next;
    for (const each of listeners) each();
  };
  return { fresh, set, seen: () => seen };
}

/** An error's code on a page, reported from wherever the page says it is. */
function Coded() {
  return createElement(ErrorCode, { error: { code: 'E507' }, ...useContext(ShownAt) });
}

function show(fresh: NewJobs, at: Route = 'applications', coded = false) {
  location.hash = `#/${at}`;
  const pages = Object.fromEntries(
    ROUTES.map((each) => [each, coded ? createElement(Coded) : null]),
  ) as Record<Route, ReactNode>;
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Shell, { pages, fresh }));
  });
}

const jobs = () => page.getByRole('navigation').getByRole('link', { name: /^Jobs/ });
/** The count shown beside "Jobs": the pill, the link's first element. */
const shownBeside = () => jobs().element().firstElementChild?.textContent;

describe('the rail’s new jobs', () => {
  it('counts them beside “Jobs”, and says so in its name', async () => {
    const { fresh, set } = counting(12);
    show(fresh);

    await expect.element(jobs()).toHaveAccessibleName('Jobs 12 new');
    await expect.poll(shownBeside).toBe('12');
    // Named from what it shows, so its name holds the words on screen (WCAG 2.5.3).
    expect(jobs().element().hasAttribute('aria-label')).toBe(false);
    set(1_204);
    await expect.element(jobs()).toHaveAccessibleName('Jobs 99+ new');
    await expect.poll(shownBeside).toBe('99+');
    set(0);
    await expect.element(jobs()).toHaveAccessibleName('Jobs');
    expect(jobs().element().textContent).toBe('Jobs');
  });

  it('counts none on the feed itself, whose page shows what’s new', async () => {
    const { fresh } = counting(5);
    show(fresh, 'jobs');

    await expect.element(jobs()).toHaveAccessibleName('Jobs');
  });
});

describe('a page’s errors', () => {
  it('report the page they’re on as their step', async () => {
    show(counting(0).fresh, 'stories', true);
    await expectReportIt('E507', 'stories');
    root?.unmount();
    document.body.replaceChildren();

    show(counting(0).fresh, 'applications', true);
    await expectReportIt('E507', 'applications');
  });
});
