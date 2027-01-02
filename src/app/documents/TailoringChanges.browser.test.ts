import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { asksOf } from '../../jobs/fit/asks';
import { Profile } from '../../profiles/profile';
import { type Change, orderFor } from '../../tailoring/changes';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { TailoringChanges } from './TailoringChanges';

/*
 * A tailoring's changes on the Documents page, as someone reads each beside their own line and
 * chooses which to use, with an invented profile and the changes their AI and code might give.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

const PLANNER = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Planning roles',
  summary: 'Route planner who keeps a fleet on time.',
  experience: [
    {
      id: 'x1',
      company: 'Northwind Freight',
      title: 'Route Planner',
      highlights: [
        'Trained 6 new planners',
        'Planned delivery routes for 40 drivers',
        'Moved the rota into SQL reports',
      ],
    },
  ],
  skills: [
    { id: 's1', name: 'Excel' },
    { id: 's2', name: 'SQL' },
    { id: 's3', name: 'Route planning' },
  ],
});

const TERMS =
  asksOf({ title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' }, [
    { headings: ['What you’ll bring'], lines: ['Route planning and SQL'] },
  ])?.terms ?? [];

const CHANGES: Change[] = [
  ...orderFor(PLANNER, TERMS),
  {
    kind: 'rewrite',
    at: { part: 'summary' },
    words: 'Route planner who keeps a fleet of 60 vans on time.',
    answers: 'You’ll plan routes for a fleet of 60 vans.',
    flags: [{ kind: 'figure', what: '60' }],
  },
  {
    kind: 'rewrite',
    at: { part: 'job', id: 'x1', line: 1 },
    words: 'Planned delivery routes for 40 drivers across three depots',
    answers: 'Plan routes across our three depots.',
    flags: [],
  },
  {
    kind: 'story',
    entry: 'e1',
    under: { part: 'job', id: 'x1' },
    words: 'Cut late deliveries by a third with a new rota',
    answers: 'Keep late deliveries to a minimum.',
    flags: [{ kind: 'more', what: 'deliveries, rota' }],
    by: TERMS,
  },
];

/** The changes as the page has them, each switch as `on` starts, kept as they're pressed. */
function shown(width: number, on = [true, true, false, true, false], stories = STORIES) {
  const chosen: boolean[][] = [];
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  function Page() {
    const [switches, setSwitches] = useState(on);
    return createElement(TailoringChanges, {
      profile: PLANNER,
      changes: CHANGES,
      on: switches,
      stories,
      onChoose: (next: boolean[]) => {
        chosen.push(next);
        setSwitches(next);
      },
    });
  }
  const made = createRoot(host);
  root = made;
  flushSync(() => {
    made.render(createElement(Page));
  });
  return { host, chosen };
}

const STORIES: ReadonlyMap<string, string> = new Map([['e1', 'The winter rota']]);

const rowOf = (words: string) => {
  const row = page.getByRole('listitem').filter({ hasText: words }).element().closest('li');
  if (row === null) throw new Error(`No row says “${words}”.`);
  return row;
};

const box = (element: Element | null) => {
  if (element === null) throw new Error('Not there.');
  return element.getBoundingClientRect();
};

describe('a tailoring’s changes on the Documents page', () => {
  it('shows each change beside theirs, grouped as the resume runs', async () => {
    shown(720);
    await expect.element(page.getByRole('heading', { name: 'Changes', level: 2 })).toBeVisible();
    await expect.element(page.getByText('3 of 5 in use')).toBeVisible();
    expect(
      page
        .getByRole('heading', { level: 3 })
        .elements()
        .map(({ textContent }) => textContent),
    ).toEqual(['Summary', 'Route Planner, Northwind Freight', 'Skills']);

    // Theirs beside it, and only the words it says differently marked.
    const line = rowOf('across three depots');
    expect(line.textContent).toContain('Planned delivery routes for 40 drivers');
    expect([...line.querySelectorAll('mark')].map(({ textContent }) => textContent)).toEqual([
      'across three depots',
    ]);
    expect(line.textContent).toContain('Answers “Plan routes across our three depots.”');

    // An order says what it puts first, the names marked; a story's line is all new, unmarked.
    const skills = rowOf('skills this job asks for');
    expect(skills.textContent).toContain('Your order');
    expect([...skills.querySelectorAll('mark')].map(({ textContent }) => textContent)).toEqual([
      'Route planning',
      'SQL',
    ]);
    const story = rowOf('Cut late deliveries');
    expect(story.querySelectorAll('mark')).toHaveLength(0);
    expect(story.textContent).toContain('New, from your stories');
    await expect
      .element(page.getByRole('link', { name: 'The winter rota' }))
      .toHaveAttribute('href', '#/stories/e1');
  });

  it.each(['light', 'dark'])(
    'says why a line was flagged, its mark on the highlighter, in %s',
    async (theme) => {
      document.documentElement.dataset['theme'] = theme;
      shown(720);
      const flag = page.getByText('Says 60, which your profile doesn’t.');
      await expect.element(flag).toBeVisible();
      const mark = flag.element().querySelector('svg');
      if (!mark) throw new Error('The flag has no mark.');
      const is = (token: string) => {
        const probe = document.createElement('span');
        probe.style.color = `var(${token}, transparent)`;
        document.body.append(probe);
        const { color } = getComputedStyle(probe);
        probe.remove();
        return color;
      };
      expect(getComputedStyle(mark).fill).toBe(is('--highlighter'));
      expect(getComputedStyle(mark).stroke).toBe(is('--on-highlighter'));
      expect(getComputedStyle(flag.element()).color).toBe(is('--panel-text'));
      await expect
        .element(page.getByText('Says what your profile doesn’t: deliveries, rota.'))
        .toBeVisible();
    },
  );

  it('switches one change at a time, each switch described by its line', async () => {
    const { chosen } = shown(720);
    const switches = page.getByRole('switch', { name: 'Use this' });
    expect(switches.elements()).toHaveLength(5);
    // The summary's switch, the first row, and it says which line it's for.
    const summary = switches.first();
    await expect.element(summary).not.toBeChecked();
    await expect
      .element(summary)
      .toHaveAccessibleDescription('Route planner who keeps a fleet of 60 vans on time.');
    await page.getByText('Use this', { exact: true }).first().click();
    expect(chosen).toEqual([[true, true, true, true, false]]);
    await expect.element(summary).toBeChecked();
    await expect.element(page.getByText('4 of 5 in use')).toBeVisible();
  });

  it('sits side by side under the columns’ names where there’s room', async () => {
    shown(720);
    await expect.element(page.getByText('For this job').first()).toBeVisible();
    const row = rowOf('across three depots');
    const [yours, theirs] = row.querySelectorAll(':scope > div');
    expect(box(theirs ?? null).left).toBeGreaterThan(box(yours ?? null).right);
    expect(Math.abs(box(theirs ?? null).top - box(yours ?? null).top)).toBeLessThan(1);
    // Each row's own names are for a screen reader here.
    expect(box(row.querySelector('p')).width).toBeLessThanOrEqual(1);
  });

  it('stacks where there isn’t, each row naming its own two', () => {
    shown(400);
    const row = rowOf('across three depots');
    const [yours, theirs] = row.querySelectorAll(':scope > div');
    expect(box(theirs ?? null).top).toBeGreaterThanOrEqual(box(yours ?? null).bottom);
    expect(box(row.querySelector('p')).width).toBeGreaterThan(1);
    expect(row.querySelector('p')?.textContent).toBe('Yours');
    const columns = document.querySelector('div[aria-hidden="true"]');
    expect(columns === null ? 0 : box(columns).height).toBe(0);
  });

  it('names no story gone since, and doesn’t link to it', async () => {
    shown(720, undefined, new Map());
    await expect.element(page.getByText('New, from your stories')).toBeVisible();
    expect(page.getByRole('link').elements()).toHaveLength(0);
  });
});
