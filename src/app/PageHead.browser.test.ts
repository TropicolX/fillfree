import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/fonts.css';
import '../ui/tokens.css';
import '../ui/base.css';
import { lineOf, wordsIn } from '../ui/browser-test-baseline';
import { Highlighter } from '../ui/components/Brand';
import { BrandBoard } from '../ui/components/BrandBoard';
import { BrandDeck } from '../ui/components/BrandDeck';
import { BrandFields } from '../ui/components/BrandFields';
import { BrandMonth } from '../ui/components/BrandMonth';
import { BrandPerson } from '../ui/components/BrandPerson';
import { BrandSheet } from '../ui/components/BrandSheet';
import brand from '../ui/components/brand-fields.module.css';
import { withMotion } from '../ui/browser-test-motion';
import { Button } from '../ui/components/Button';
import styles from './page-head.module.css';
import { HeadWays, PageBody, PageFrameContext, PageHead } from './PageHead';

/* A working page's head: the full head and the band, and its ways to start as the head draws them. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

describe('a head’s ways to start', () => {
  it('sets “or” on the baseline of the link it leads into, in its own smaller type', async () => {
    const host = document.createElement('div');
    host.dataset['surface'] = 'brand';
    host.style.width = '800px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(HeadWays, {
          main: createElement(Button, { variant: 'cta', children: 'Add an application' }),
          others: createElement(Button, { variant: 'link', children: 'Import a CSV' }),
        }),
      );
    });
    const link = page.getByRole('button', { name: 'Import a CSV' });
    await expect.element(link).toBeVisible();

    const or = lineOf(wordsIn(host, 'or'));
    const way = lineOf(wordsIn(link.element(), 'Import a CSV'));
    expect(or.size).toBeLessThan(way.size);
    expect(or.baseline).toBeCloseTo(way.baseline, 1);
  });
});

/** A head `wide` pixels across, a band or the full head, with a line, a sentence and two ways. */
function head(band: boolean, wide: number) {
  const host = document.createElement('div');
  host.style.width = `${String(wide)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(PageHead, {
        title: 'Applications',
        line: createElement(
          'span',
          null,
          createElement(Highlighter, { size: 'step', children: '2' }),
          ' in play.',
        ),
        sentence: 'Sent and still open, from Applied to Offer.',
        picture: createElement('span', null, 'A picture'),
        band,
        children: createElement(HeadWays, {
          main: createElement(Button, { variant: 'cta', children: 'Add an application' }),
          others: createElement(Button, { variant: 'link', children: 'Import a CSV' }),
        }),
      }),
    );
  });
  const part = (name: string) => {
    const found = host.querySelector(`.${styles[name] ?? ''}`);
    if (found === null) throw new Error(`No ${name}.`);
    return found;
  };
  return {
    head: part('head'),
    line: part('line'),
    says: part('says').getBoundingClientRect(),
    ways: part('action').getBoundingClientRect(),
  };
}

const middle = (box: DOMRect) => box.top + box.height / 2;

describe('a head as a band', () => {
  it('sets its line at 40px, with its ways at its end, centred on its words, and no picture', async () => {
    const band = head(true, 1024);
    await expect.element(page.getByRole('button', { name: 'Import a CSV' })).toBeVisible();

    expect(getComputedStyle(band.line).fontSize).toBe('40px');
    expect(getComputedStyle(band.head).paddingBlockStart).toBe('28px');
    // The word on the highlighter, in the proportions it has at the line's size.
    const lit = band.line.querySelector('[data-size]');
    if (lit === null) throw new Error('No highlighter.');
    expect(getComputedStyle(lit).paddingInlineStart).toBe('6px');
    expect(band.ways.left).toBeGreaterThan(band.says.right);
    expect(middle(band.ways)).toBeCloseTo(middle(band.says), 0);
    expect(band.head.textContent).not.toContain('A picture');
  });

  it('puts its ways under its words, together, where the two don’t fit side by side', async () => {
    const band = head(true, 600);
    await expect.element(page.getByRole('button', { name: 'Import a CSV' })).toBeVisible();

    // Still the band, its words not squeezed beside its ways.
    expect(getComputedStyle(band.line).fontSize).toBe('40px');
    expect(band.ways.top).toBeGreaterThanOrEqual(band.says.bottom);
    const pill = page.getByRole('button', { name: 'Add an application' }).element();
    const link = page.getByRole('button', { name: 'Import a CSV' }).element();
    expect(link.getBoundingClientRect().top).toBeLessThan(pill.getBoundingClientRect().bottom);
  });

  it('is the full head otherwise: the line at 64px, the ways under the words, and the picture', async () => {
    // The line's size follows the window under 460px (DESIGN 5), so the window is the dashboard's
    // narrowest, as the head is; it goes back to how the tests after this one expect it.
    await page.viewport(1024, 900);
    try {
      const full = head(false, 1024);
      await expect.element(page.getByRole('button', { name: 'Import a CSV' })).toBeVisible();

      expect(getComputedStyle(full.line).fontSize).toBe('64px');
      expect(getComputedStyle(full.head).paddingBlockStart).toBe('40px');
      expect(full.ways.top).toBeGreaterThan(full.says.bottom);
      expect(full.head.textContent).toContain('A picture');
    } finally {
      await page.viewport(414, 896);
    }
  });
});

/** Each working page's picture, as its head shows it on an empty page. */
const PICTURES = [
  ['Jobs', () => createElement(BrandFields, { still: true })],
  ['Applications', () => createElement(BrandBoard)],
  ['Interviews', () => createElement(BrandMonth)],
  ['Profiles', () => createElement(BrandPerson)],
  ['Stories', () => createElement(BrandDeck)],
  ['Documents', () => createElement(BrandSheet)],
] as const;

describe('a head’s picture', () => {
  it('marks the Interviews month’s day on the highlighter with no caret, as fillfree fills no day', () => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(createElement(BrandMonth));
    });
    expect(host.querySelectorAll(`.${brand['top'] ?? ''}`)).toHaveLength(1);
    expect(host.querySelectorAll(`.${brand['caret'] ?? ''}`)).toHaveLength(0);
  });

  it.each(PICTURES)(
    'stands whole on the ground, centred on the words, with nothing under it: %s',
    async (title, picture) => {
      // From 1280px of window, where the head has its picture.
      await page.viewport(1280, 900);
      try {
        const host = document.createElement('div');
        host.style.width = '1040px';
        document.body.append(host);
        root = createRoot(host);
        flushSync(() => {
          root?.render(
            createElement(PageHead, {
              title,
              line: 'nothing yet.',
              sentence: 'What comes here, and how.',
              picture: picture(),
              children: createElement(Button, { variant: 'cta', children: 'Start' }),
            }),
          );
        });
        await expect.element(page.getByRole('button', { name: 'Start' })).toBeVisible();
        const ground = host.querySelector(`.${styles['head'] ?? ''}`);
        const head = ground?.getBoundingClientRect();
        const words = host.querySelector(`.${styles['words'] ?? ''}`)?.getBoundingClientRect();
        const drawing = host.querySelector(`.${styles['picture'] ?? ''} svg`);
        const box = drawing?.getBoundingClientRect();
        if (head === undefined || words === undefined || box === undefined) {
          throw new Error('No head, words or picture.');
        }
        // No block under it, the mark's ink that ran off the head's foot.
        expect(drawing?.querySelectorAll(`.${brand['bottom'] ?? ''}`)).toHaveLength(0);
        // Whole, inside the head, as wide as ever and as far in from its right edge.
        expect(box.width).toBe(280);
        expect(box.top).toBeGreaterThanOrEqual(head.top);
        expect(box.bottom).toBeLessThanOrEqual(head.bottom);
        const edge = parseFloat(getComputedStyle(ground ?? document.body).borderRightWidth);
        expect(head.right - edge - box.right).toBeCloseTo(45, 0);
        expect(middle(box)).toBeCloseTo(middle(words), 0);
        // The words keep their room beside it.
        expect(box.left - words.right).toBeGreaterThanOrEqual(40);
      } finally {
        await page.viewport(414, 896);
      }
    },
  );
});

type Progress = Parameters<typeof PageHead>[0]['progress'];
type More = Partial<Parameters<typeof PageHead>[0]>;

/** A band's head with the week's progress: its words, and its days or its goal's bar. */
function weekHead(progress: Progress, more: More = {}) {
  const host = document.createElement('div');
  host.style.width = '1024px';
  document.body.append(host);
  root = createRoot(host);
  weekAgain(progress, more);
  return host;
}

/** The same head drawn again with the week as it is now. */
function weekAgain(progress: Progress, more: More = {}) {
  flushSync(() => {
    root?.render(createElement(PageHead, { title: 'Applications', progress, band: true, ...more }));
  });
}

describe('a head’s week', () => {
  const days = (host: HTMLElement) =>
    [...host.querySelectorAll('[data-state]')].map((day) => [
      day.textContent,
      day.getAttribute('data-state'),
      day.hasAttribute('data-today'),
    ]);

  it('draws its days without a goal, from the week’s first: a day one went done, today marked', async () => {
    const host = weekHead({
      words: '3 sent this week',
      days: { sent: [0, 2, 0, 1, 0, 0, 0], today: 3, firstDay: 7 },
    });
    await expect.element(page.getByText('3 sent this week')).toBeVisible();
    expect(days(host)).toEqual([
      ['S', 'upcoming', false],
      ['M', 'done', false],
      ['T', 'upcoming', false],
      ['W', 'done', true],
      ['T', 'upcoming', false],
      ['F', 'upcoming', false],
      ['S', 'upcoming', false],
    ]);
    // Heard as the words alone.
    expect(host.querySelector('[data-state]')?.closest('[aria-hidden="true"]')).not.toBeNull();
    // A day done is filled in the ground's text, today's letter on the highlighter, and the whole
    // week as wide as the goal's bar.
    const [, monday, , wednesday] = host.querySelectorAll('[data-state] > span:first-child');
    const ground = (element: Element | undefined) =>
      element === undefined ? '' : getComputedStyle(element).backgroundColor;
    expect(ground(monday)).toBe('rgb(255, 255, 255)');
    expect(ground(host.querySelector('[data-today] > span:last-child') ?? undefined)).toBe(
      'rgb(255, 228, 92)',
    );
    expect(ground(wednesday)).toBe('rgb(255, 255, 255)');
    expect(host.querySelector('[data-state]')?.parentElement?.getBoundingClientRect().width).toBe(
      240,
    );
  });

  it('starts on Monday where the week does', async () => {
    const host = weekHead({
      words: 'None sent yet this week',
      days: { sent: [0, 0, 0, 0, 0, 0, 0], today: 0, firstDay: 1 },
    });
    await expect.element(page.getByText('None sent yet this week')).toBeVisible();
    expect(days(host).map(([letter]) => letter)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  });

  /** The segments filling, by their place, each with its sweep's duration and how it plays. */
  const filling = (host: HTMLElement) =>
    [...host.querySelectorAll('[data-state]')].flatMap((day, index) => {
      const mark = day.matches('[data-filling]') ? day : day.querySelector('[data-filling]');
      const fill = mark?.firstElementChild;
      if (fill === null || fill === undefined) return [];
      const [sweep] = fill.getAnimations();
      return [[index, getComputedStyle(fill).animationDuration, sweep?.playState ?? 'none']];
    });
  const week = (sent: number[]) => ({
    words: '',
    days: { sent, today: 2, firstDay: 1 },
  });

  it('fills today’s segment from the left as one goes while it’s open, and empties it at once when it’s undone', async () => {
    await withMotion();
    const host = weekHead(week([1, 0, 0, 0, 0, 0, 0]));
    expect(filling(host)).toEqual([]);

    weekAgain(week([1, 0, 1, 0, 0, 0, 0]));
    expect(filling(host)).toEqual([[2, '0.48s', 'running']]);
    expect(days(host)[2]).toEqual(['W', 'done', true]);
    // A second one today fills nothing more.
    weekAgain(week([1, 0, 2, 0, 0, 0, 0]));
    expect(filling(host)).toEqual([[2, '0.48s', 'running']]);

    weekAgain(week([1, 0, 0, 0, 0, 0, 0]));
    expect(filling(host)).toEqual([]);
    expect(days(host)[2]).toEqual(['W', 'upcoming', true]);
  });

  it('draws a day gone before the head opened as done, with nothing filling', async () => {
    await withMotion();
    const host = weekHead(week([1, 0, 1, 0, 0, 0, 0]));
    expect(days(host)[2]).toEqual(['W', 'done', true]);
    expect(filling(host)).toEqual([]);
  });

  it('fills the goal’s next segment as one goes, and empties it at once when it’s undone', async () => {
    await withMotion();
    const goal = (done: number) => ({ words: '', bar: { done, of: 3 } });
    const host = weekHead(goal(1));
    expect(filling(host)).toEqual([]);
    weekAgain(goal(2));
    expect(filling(host)).toEqual([[1, '0.48s', 'running']]);
    weekAgain(goal(1));
    expect(filling(host)).toEqual([]);
    expect(days(host).map(([, state]) => state)).toEqual(['done', 'upcoming', 'upcoming']);
  });

  it('fills at once with reduced motion', () => {
    const host = weekHead(week([0, 0, 0, 0, 0, 0, 0]));
    weekAgain(week([0, 0, 1, 0, 0, 0, 0]));
    expect(filling(host)).toEqual([[2, '0s', 'none']]);
    expect(days(host)[2]).toEqual(['W', 'done', true]);
  });

  it('draws the goal’s bar where there’s a goal, not the days', async () => {
    const host = weekHead({
      words: '1 of 3 sent this week',
      bar: { done: 1, of: 3 },
      days: { sent: [0, 1, 0, 0, 0, 0, 0], today: 1, firstDay: 1 },
    });
    await expect.element(page.getByText('1 of 3 sent this week')).toBeVisible();
    expect(days(host)).toEqual([
      ['', 'done', false],
      ['', 'upcoming', false],
      ['', 'upcoming', false],
    ]);
  });
});

describe('where a head’s week goes', () => {
  const WEEK = {
    words: '1 of 3 this week',
    total: 14,
    bar: { done: 1, of: 3 },
  };
  const SEARCH = { search: createElement('input', { 'aria-label': 'Search' }) };
  const boxOf = (host: HTMLElement, name: string) => {
    const found = host.querySelector(`.${styles[name] ?? ''}`);
    if (found === null) throw new Error(`No ${name}.`);
    return found.getBoundingClientRect();
  };

  it('is at the band’s end over a search, where another page has its ways', async () => {
    onTestFinished(() => page.viewport(414, 896));
    await page.viewport(1280, 900);
    const host = weekHead(WEEK, { ...SEARCH, line: '3 fit you well.' });
    await expect.element(page.getByText('3 fit you well.')).toBeVisible();
    expect(boxOf(host, 'progress').left).toBeGreaterThan(boxOf(host, 'says').right);
    // Then the search, across the band under both.
    expect(boxOf(host, 'search').top).toBeGreaterThan(boxOf(host, 'progress').bottom);
    expect(boxOf(host, 'search').width).toBeGreaterThan(boxOf(host, 'says').width);
  });

  it('is under the head’s words with no search, or where the band’s end has its ways', async () => {
    onTestFinished(() => page.viewport(414, 896));
    await page.viewport(1280, 900);
    const ways = {
      children: createElement(Button, { variant: 'cta', children: 'Add an application' }),
    };
    for (const more of [{}, ways, { ...SEARCH, ...ways }]) {
      const host = weekHead(WEEK, { ...more, line: '3 in play.' });
      await expect.element(page.getByText('3 in play.')).toBeVisible();
      expect(boxOf(host, 'progress').top).toBeGreaterThan(boxOf(host, 'line').bottom);
      expect(boxOf(host, 'progress').left).toBeCloseTo(boxOf(host, 'line').left, 0);
      // Its bar first, then what it says, though that's read first.
      expect(boxOf(host, 'progressWords').left).toBeGreaterThan(boxOf(host, 'bar').right);
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('says how many were ever sent only once one has', async () => {
    const host = weekHead({ ...WEEK, total: 14 });
    await expect.element(page.getByText('1 of 3 this week')).toBeVisible();
    expect(host.textContent).toContain('14 sent so far, 1 of 3 this week');
    weekAgain({ ...WEEK, words: 'None sent yet this week', total: 0 });
    expect(host.textContent).toContain('None sent yet this week');
    expect(host.textContent).not.toContain('so far');
  });
});

describe('a page’s body', () => {
  it('tells the notice at its top whether the page has anything on it yet', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const show = (empty?: boolean) => {
      flushSync(() => {
        root?.render(
          createElement(
            PageFrameContext.Provider,
            {
              value: {
                heading: null,
                title: () => () => undefined,
                notice: (nothing) => (nothing ? 'All six steps' : 'One line'),
              },
            },
            createElement(PageBody, empty === undefined ? null : { empty }, ' over the page'),
          ),
        );
      });
    };
    show(true);
    await expect.element(page.getByText('All six steps over the page')).toBeVisible();
    show();
    await expect.element(page.getByText('One line over the page')).toBeVisible();
  });
});
