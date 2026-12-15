import { createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { ErrorCode, ShownAt } from '../errors/Failure';
import { expectReportIt } from '../errors/report-it.fixture';
import type { NewJobs } from './new-jobs';
import { PageBody, PageHead } from './PageHead';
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

describe('the rail’s look', () => {
  /** A colour token as the browser gives a computed colour. */
  const token = (name: string) => {
    const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
  };
  const link = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });

  it('marks the page it’s on with a short bar in the accent at its chip’s start, and no other', async () => {
    show(counting(0).fresh, 'applications');
    const current = link('Applications');
    await expect.element(current).toHaveAttribute('aria-current', 'page');

    const mark = getComputedStyle(current.element(), '::before');
    expect(mark.content).toBe('""');
    expect([mark.backgroundColor, mark.width, mark.height]).toEqual([
      token('--accent'),
      '4px',
      '18px',
    ]);
    // At the chip's start, clear of its words.
    const chip = current.element().getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(current.element());
    expect(Number.parseFloat(mark.left)).toBe(10);
    expect(words.getBoundingClientRect().left - chip.left).toBe(24);
    expect(getComputedStyle(link('Jobs').element(), '::before').content).toBe('none');
  });

  it('counts what’s new in the muted small type, not on the highlighter', async () => {
    show(counting(12).fresh);
    await expect.poll(shownBeside).toBe('12');

    const count = getComputedStyle(jobs().element().firstElementChild ?? jobs().element());
    expect([count.color, count.backgroundColor, count.fontSize]).toEqual([
      token('--panel-muted'),
      'rgba(0, 0, 0, 0)',
      '13px',
    ]);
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

describe('a page’s heading', () => {
  it('keeps the focus a move gives it as the page draws its heading anew', async () => {
    // A page that draws its heading three ways, one after another, as the Jobs page does while it
    // loads, once its jobs are in, and when they can't be read.
    let next = () => undefined as unknown;
    function Loading() {
      return createElement(PageHead, { title: 'Jobs', counting: true });
    }
    function Shown() {
      return createElement(PageHead, { title: 'Jobs', line: '2 fit you well.' });
    }
    function Failed() {
      return createElement(PageBody, { plain: 'Jobs' }, createElement('p', null, 'Not read.'));
    }
    function Jobs() {
      const [step, setStep] = useState(0);
      useEffect(() => {
        next = () => {
          flushSync(() => {
            setStep((now) => now + 1);
          });
        };
      }, []);
      return createElement([Loading, Shown, Failed][step] ?? Failed);
    }
    location.hash = '#/applications';
    const pages = Object.fromEntries(
      ROUTES.map((each) => [each, each === 'jobs' ? createElement(Jobs) : null]),
    ) as Record<Route, ReactNode>;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(createElement(Shell, { pages, fresh: counting(0).fresh }));
    });

    location.hash = '#/jobs';
    const heading = page.getByRole('heading', { level: 1 });
    await expect.element(heading).toHaveFocus();

    next();
    await expect.element(page.getByText('2 fit you well.')).toBeVisible();
    expect(document.activeElement).toBe(heading.element());

    next();
    await expect.element(page.getByText('Not read.')).toBeVisible();
    expect(document.activeElement).toBe(heading.element());
  });
});
