import { createElement, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { ErrorCode, ShownAt } from '../errors/Failure';
import { expectReportIt } from '../errors/report-it.fixture';
import type { Live } from './live';
import { PageBody, PageHead, useThingTitle } from './PageHead';
import { ROUTES, sayPressed, usePressed, type Route } from './router';
import { Shell } from './Shell';
import type { Waiting } from './waiting';

/*
 * The dashboard's rail, with what's waiting beside "Applications" and "Interviews" (DESIGN 7, "The
 * rail"), and nothing beside "Jobs".
 */

let root: Root | undefined;

afterEach(() => {
  vi.useRealTimers();
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

/** An error's code on a page, reported from wherever the page says it is. */
function Coded() {
  return createElement(ErrorCode, { error: { code: 'E507' }, ...useContext(ShownAt) });
}

/** What's waiting as the rail hears of it, and a way to change it. */
function waitingFor(start: Waiting) {
  let waiting = start;
  const listeners = new Set<() => void>();
  const read: Live<Waiting> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => waiting,
  };
  const set = (next: Waiting) => {
    waiting = next;
    for (const each of listeners) each();
  };
  return { read, set };
}

function show(
  at: Route = 'applications',
  coded = false,
  {
    feed = null,
    ...more
  }: { feed?: ReactNode; waiting?: Live<Waiting>; clock?: () => number } = {},
) {
  location.hash = `#/${at}`;
  const pages = Object.fromEntries(
    ROUTES.map((each) => [each, coded ? createElement(Coded) : each === 'jobs' ? feed : null]),
  ) as Record<Route, ReactNode>;
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Shell, { pages, ...more }));
  });
}

describe('a page’s own link in the rail', () => {
  /** What was said to be pressed, with one page's own told of it. */
  function Told({ told }: { told: string[] }) {
    usePressed(
      'jobs',
      useCallback(() => {
        told.push('jobs');
      }, [told]),
    );
    return null;
  }

  it('tells the page it’s pressed, though its address is the same, and no other', () => {
    // Pressed without the mouse, after which the browser would show no ring in the tests after.
    const press = (name: string, more: MouseEventInit = {}) => {
      const link = page.getByRole('navigation').getByRole('link', { name }).element();
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...more }));
    };
    const told: string[] = [];
    show('jobs', false, { feed: createElement(Told, { told }) });
    press('Jobs');
    expect(told).toEqual(['jobs']);
    press('Stories');
    expect(told).toEqual(['jobs']);
    // Gone from the screen, it hears no more of it.
    root?.unmount();
    sayPressed('jobs');
    expect(told).toEqual(['jobs']);
  });

  it('leaves the page be where its link is pressed for another tab', () => {
    const told: string[] = [];
    show('jobs', false, { feed: createElement(Told, { told }) });
    const link = page.getByRole('navigation').getByRole('link', { name: 'Jobs' }).element();
    // The browser's own answer to it: this one would open a tab beside the test.
    link.addEventListener('click', (event) => {
      event.preventDefault();
    });
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [key]: true }));
    }
    expect(told).toEqual([]);
  });
});

describe('what’s waiting, counted in the rail', () => {
  const HOUR = 3_600_000;
  /** Noon on 15 December, in the device's own time, as the days steps are due by are. */
  const NOON = new Date(2026, 11, 15, 12).getTime();
  const link = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });
  const countOf = (name: string) => () => link(name).element().firstElementChild?.textContent;

  it('counts the next steps due today or before beside “Applications”, on its page too', async () => {
    const { read, set } = waitingFor({
      due: ['2026-12-01', '2026-12-15', '2026-12-16'],
      ends: [],
    });
    show('applications', false, { waiting: read, clock: () => NOON });

    await expect.element(link('Applications')).toHaveAccessibleName('Applications 2 steps due');
    await expect.poll(countOf('Applications')).toBe('2');
    expect(link('Applications').element().getAttribute('aria-current')).toBe('page');
    await expect.element(link('Interviews')).toHaveAccessibleName('Interviews');
    set({ due: ['2026-12-15', '2026-12-20'], ends: [] });
    await expect.element(link('Applications')).toHaveAccessibleName('Applications 1 step due');
    // Named from what it shows, so its name holds the words on screen (WCAG 2.5.3).
    expect(link('Applications').element().hasAttribute('aria-label')).toBe(false);
    set({ due: Array.from({ length: 1_204 }, () => '2026-12-15'), ends: [] });
    await expect.element(link('Applications')).toHaveAccessibleName('Applications 99+ steps due');
    await expect.poll(countOf('Applications')).toBe('99+');
    set({ due: ['2026-12-20'], ends: [] });
    await expect.element(link('Applications')).toHaveAccessibleName('Applications');
    expect(link('Applications').element().textContent).toBe('Applications');
  });

  it('counts the interviews not over yet beside “Interviews”, on its page too', async () => {
    const { read } = waitingFor({
      due: [],
      ends: [NOON - HOUR, NOON + HOUR, NOON + 72 * HOUR],
    });
    show('interviews', false, { waiting: read, clock: () => NOON });

    await expect.element(link('Interviews')).toHaveAccessibleName('Interviews 2 coming up');
    await expect.poll(countOf('Interviews')).toBe('2');
    await expect.element(link('Applications')).toHaveAccessibleName('Applications');
  });

  it('looks at the clock each minute: a step falls due at midnight, an interview goes as it ends', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = new Date(2026, 11, 15, 23, 59, 30).getTime();
    const { read } = waitingFor({ due: ['2026-12-16'], ends: [now + 40_000] });
    show('jobs', false, { waiting: read, clock: () => now });
    await expect.element(link('Interviews')).toHaveAccessibleName('Interviews 1 coming up');
    await expect.element(link('Applications')).toHaveAccessibleName('Applications');

    now += 60_000;
    vi.advanceTimersByTime(60_000);

    await expect.element(link('Applications')).toHaveAccessibleName('Applications 1 step due');
    await expect.element(link('Interviews')).toHaveAccessibleName('Interviews');
  });
});

it('says over every page that the browser’s offline, and what still works, only while it is', async () => {
  let online = true;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  try {
    show();
    const line = page.getByText('You’re offline.', { exact: false }).first();
    await expect.element(line).not.toBeInTheDocument();
    online = false;
    dispatchEvent(new Event('offline'));
    await expect.element(line).toBeVisible();
    expect(page.getByRole('main').element().firstElementChild?.textContent).toMatch(
      /^You’re offline\. Everything kept on this computer still works\. New jobs come in/u,
    );
  } finally {
    Reflect.deleteProperty(navigator, 'onLine');
  }
});

describe('the rail’s look', () => {
  // A window as the dashboard's is: in one as narrow as the tests', the rail is over the page.
  beforeEach(() => page.viewport(1_280, 900));
  afterEach(() => page.viewport(414, 896));

  /** A colour token as the browser gives a computed colour. */
  const token = (name: string) => {
    const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
  };
  const link = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });

  it('stays where it is while a long page scrolls beside it', async () => {
    await page.viewport(1280, 900);
    // The window goes back to how the tests after this one expect it, pass or fail.
    try {
      location.hash = '#/jobs';
      const tall: ReactNode = createElement('div', { style: { height: '3000px' } });
      const pages = Object.fromEntries(ROUTES.map((each) => [each, tall])) as Record<
        Route,
        ReactNode
      >;
      const host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
      flushSync(() => {
        root?.render(createElement(Shell, { pages }));
      });
      await expect.element(link('Jobs')).toBeVisible();
      const before = link('Jobs').element().getBoundingClientRect().top;

      window.scrollTo(0, 1500);
      await expect.poll(() => window.scrollY).toBe(1500);
      expect(link('Jobs').element().getBoundingClientRect().top).toBeCloseTo(before, 0);
    } finally {
      window.scrollTo(0, 0);
      await page.viewport(414, 896);
    }
  });

  it('goes over the page at 200% zoom, its links side by side, and leaves the page the window', async () => {
    await page.viewport(640, 450);
    location.hash = '#/jobs';
    const words: ReactNode = createElement('p', null, 'The page');
    const pages = Object.fromEntries(ROUTES.map((each) => [each, words])) as Record<
      Route,
      ReactNode
    >;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(createElement(Shell, { pages }));
    });
    await expect.element(link('Jobs')).toBeVisible();

    const box = (element: Element) => element.getBoundingClientRect();
    expect(box(link('Applications').element()).top).toBe(box(link('Jobs').element()).top);
    const main = box(page.getByRole('main').element());
    expect(main.top).toBeGreaterThanOrEqual(box(link('Settings').element()).bottom);
    expect(main.width).toBeGreaterThan(600);
    expect(document.documentElement.scrollWidth).toBe(innerWidth);
    // The chip alone marks the page it's on: there's no edge for the bar.
    const { content } = getComputedStyle(link('Jobs').element(), '::before');
    expect(content).toBe('none');
  });

  it('leaves every page’s head to the page, Settings’ and the report’s too', async () => {
    const pages = Object.fromEntries(ROUTES.map((each) => [each, null])) as Record<
      Route,
      ReactNode
    >;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    for (const route of ROUTES) {
      location.hash = `#/${route}`;
      flushSync(() => {
        root?.render(createElement(Shell, { pages }));
      });
      const main = page.getByRole('main');
      await expect.element(main).toBeInTheDocument();
      expect([route, main.element().childElementCount]).toEqual([route, 0]);
    }
  });

  it('ends a page’s body on its own panel under its last line, not at the window’s foot', async () => {
    await page.viewport(1280, 900);
    try {
      location.hash = '#/settings';
      const short: ReactNode = createElement(
        PageBody,
        null,
        createElement('div', { style: { height: '200px' } }),
      );
      const pages = Object.fromEntries(ROUTES.map((each) => [each, short])) as Record<
        Route,
        ReactNode
      >;
      const host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
      flushSync(() => {
        root?.render(createElement(Shell, { pages }));
      });
      const panel = page.getByRole('main').element().firstElementChild;
      if (panel === null) throw new Error('No body');
      const last = panel.lastElementChild?.getBoundingClientRect().bottom ?? 0;
      const style = getComputedStyle(panel);
      const foot =
        Number.parseFloat(style.paddingBottom) + Number.parseFloat(style.borderBottomWidth);
      expect(panel.getBoundingClientRect().bottom).toBeCloseTo(last + foot, 0);
      expect(panel.getBoundingClientRect().bottom).toBeLessThan(600);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('marks the page it’s on with a short bar in the accent at its chip’s start, and no other', async () => {
    show('applications');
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

  it('lights Settings while the report shows, as where they are, not as the page', async () => {
    show('report');
    const settings = link('Settings');
    await expect.element(settings).toHaveAttribute('aria-current', 'true');
    expect(document.querySelectorAll('nav [aria-current="page"]')).toHaveLength(0);
    // Drawn as the page it's on is.
    const lit = getComputedStyle(settings.element());
    expect([lit.backgroundColor, lit.fontWeight]).toEqual([token('--panel'), '700']);
    expect(getComputedStyle(settings.element(), '::before').content).toBe('""');
    expect(getComputedStyle(link('Jobs').element(), '::before').content).toBe('none');
  });

  it('counts what’s waiting in the muted small type, not on the highlighter', async () => {
    const { read } = waitingFor({ due: ['2026-12-15'], ends: [] });
    const noon = new Date(2026, 11, 15, 12).getTime();
    show('applications', false, { waiting: read, clock: () => noon });
    const applications = link('Applications');
    await expect.element(applications).toHaveAccessibleName('Applications 1 step due');

    const element = applications.element();
    const count = getComputedStyle(element.firstElementChild ?? element);
    expect([count.color, count.backgroundColor, count.fontSize]).toEqual([
      token('--panel-muted'),
      'rgba(0, 0, 0, 0)',
      '13px',
    ]);
  });
});

describe('a page’s errors', () => {
  it('report the page they’re on as their step', async () => {
    show('stories', true);
    await expectReportIt('E507', 'stories');
    root?.unmount();
    document.body.replaceChildren();

    show('applications', true);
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
      root?.render(createElement(Shell, { pages }));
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

describe('one thing’s page', () => {
  /** A job's page as it's drawn: its name said, its title once it's read, and a way in kept out
      of sight under it, as Stories keeps one under a story. */
  let draw: (step: number) => unknown = () => undefined;
  function Title({ children }: { children: string }) {
    const titled = useThingTitle();
    return createElement('h2', { ref: titled, tabIndex: -1 }, children);
  }
  function Job() {
    const [step, setStep] = useState(0);
    useEffect(() => {
      draw = (next) => {
        flushSync(() => {
          setStep(next);
        });
      };
    }, []);
    // Another job's title in its place at step 3.
    const shown = step === 3 ? 'Harbour Pilot' : step >= 1 ? 'Dock Scheduler' : undefined;
    return createElement(
      PageBody,
      { one: 'Jobs' },
      shown !== undefined && createElement(Title, { key: shown, children: shown }),
      step === 2 && createElement('div', { hidden: true }, createElement(Title, null, 'Kept')),
    );
  }
  function showJob(notice?: () => ReactNode) {
    location.hash = '#/applications';
    const pages = Object.fromEntries(
      ROUTES.map((each) => [each, each === 'jobs' ? createElement(Job) : null]),
    ) as Record<Route, ReactNode>;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(createElement(Shell, { pages, ...(notice && { notice }) }));
    });
  }

  it('says the page’s name, draws none of it, and shows no notice over the thing', async () => {
    showJob(() => createElement('p', null, 'Finish setting up'));
    location.hash = '#/jobs';
    const named = page.getByRole('heading', { level: 1, name: 'Jobs' });
    await expect.element(named).toBeInTheDocument();
    const box = named.element().getBoundingClientRect();
    expect([box.width, box.height]).toEqual([1, 1]);
    expect(getComputedStyle(named.element()).clipPath).toBe('inset(50%)');
    expect(page.getByText('Finish setting up').elements()).toHaveLength(0);
  });

  it('gives a move’s focus to the thing’s title once it’s drawn, and “Skip to the page” too', async () => {
    showJob();
    location.hash = '#/jobs';
    // While it's read, the page's name has the focus.
    const named = page.getByRole('heading', { level: 1, name: 'Jobs' });
    await expect.element(named).toHaveFocus();

    draw(1);
    const title = page.getByRole('heading', { level: 2, name: 'Dock Scheduler' });
    await expect.element(title).toHaveFocus();

    // With a title kept out of sight after it, the one in view still takes the skip's focus.
    draw(2);
    page.getByRole('button', { name: 'Skip to the page' }).element().focus();
    await page.getByRole('button', { name: 'Skip to the page' }).click();
    await expect.element(title).toHaveFocus();
  });

  it('hands a focused title’s focus on to one drawn in its place, and to none drawn later', async () => {
    showJob();
    location.hash = '#/jobs';
    await expect.element(page.getByRole('heading', { level: 1, name: 'Jobs' })).toHaveFocus();
    draw(1);
    await expect.element(page.getByRole('heading', { name: 'Dock Scheduler' })).toHaveFocus();

    // Another job in its place, in the same change: the focus goes on to its title.
    draw(3);
    await expect.element(page.getByRole('heading', { name: 'Harbour Pilot' })).toHaveFocus();

    // Gone with nothing in its place, as on the browser's Back to the list. A title drawn later
    // takes nothing from where the keyboard has gone since.
    draw(0);
    await expect.poll(() => document.activeElement).toBe(document.body);
    const skip = page.getByRole('button', { name: 'Skip to the page' }).element();
    if (!(skip instanceof HTMLElement)) throw new Error('No skip button');
    skip.focus();
    draw(1);
    await expect.element(page.getByRole('heading', { name: 'Dock Scheduler' })).toBeVisible();
    expect(document.activeElement).toBe(skip);
  });
});
