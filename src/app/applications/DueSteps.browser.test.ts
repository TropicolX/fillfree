import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { ApplicationRecord, Step } from '../../tracker/record';
import { withMotion } from '../../ui/browser-test-motion';
import { GlideScope } from '../../ui/components/Glide';
import { Toasts } from '../../ui/components/Toast';
import { shortDay } from '../short-day';
import { cardOf } from './board';
import { DueSteps, forgetShownForAddress } from './DueSteps';
import { fadeOf, holdMoments } from './held.fixture';
import type { ApplicationChanges } from './application-changes';
/** A day as the text matcher reads it, which takes its no-break spaces for spaces. */
const spaced = (day: string) => day.replace(/\u00a0/g, ' ');

/*
 * "Next steps" on the Applications page: the steps due across applications, over records kept in
 * memory, each change shown again as the board's read would.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  forgetShownForAddress();
});

const NOW = new Date(2026, 11, 16, 10).getTime();
/** A day in December as the page writes it, in the browser's own language. */
const day = (date: number) => shortDay(new Date(2026, 11, date).getTime(), NOW);
/** A background with nothing painted. */
const CLEAR = 'rgba(0, 0, 0, 0)';

const record = (id: string, over: Partial<ApplicationRecord>): ApplicationRecord => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  title: 'Fleet Planner',
  stage: 'applied',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
  ...over,
});

const step = (id: string, words: string, due?: string, at = 1): Step => ({
  id,
  words,
  at,
  ...(due === undefined ? {} : { due }),
});

const RECORDS = [
  record('a', {
    title: 'Harbour Pilot',
    company: 'Practice Studio',
    steps: [step('s1', 'Post the signed form', '2026-12-18'), step('s2', 'Ask about the rota')],
  }),
  record('b', {
    title: 'Deck Officer',
    steps: [
      step('s3', 'Call the recruiter back', '2026-12-16'),
      step('s4', 'Write to the captain', '2026-12-15'),
    ],
  }),
];

/**
 * The section over `first`, its steps changed through a stand-in for the records that fails where
 * told to; what was asked of it is kept.
 */
function show(
  first: ApplicationRecord[],
  { failing = false, opensHere = false, slowUnticks = false, glide = false } = {},
) {
  const asked: [string, Step][] = [];
  let change: (records: ApplicationRecord[]) => void = () => undefined;
  /** With slow unticks, the last untick: kept as `saved` is called, read back as `read` is. */
  const untick: { saved: () => void; read: () => void } = {
    saved: () => undefined,
    read: () => undefined,
  };
  const host = document.createElement('div');
  host.style.width = '900px';
  document.body.append(host);
  root = createRoot(host);
  function Shown() {
    const [records, setRecords] = useState(first);
    change = setRecords;
    const changes: Pick<ApplicationChanges, 'replace'> = {
      replace: (id, _list, item) => {
        asked.push([id, item as Step]);
        if (failing)
          return Promise.reject(new Error('DatabaseClosedError: the database is closed'));
        const store = () => {
          setRecords((now) =>
            now.map((each) =>
              each.id === id
                ? {
                    ...each,
                    steps: each.steps.map((one) => (one.id === item.id ? (item as Step) : one)),
                  }
                : each,
            ),
          );
        };
        if (!slowUnticks || (item as Step).doneAt !== undefined) {
          store();
          return Promise.resolve(true);
        }
        untick.read = () => {
          flushSync(store);
        };
        return new Promise((resolve) => {
          untick.saved = () => {
            resolve(true);
          };
        });
      },
    };
    const due = createElement(DueSteps, {
      cards: records.map((each) => cardOf(each)),
      now: NOW,
      changes,
      opensHere,
    });
    return createElement(
      'div',
      null,
      // As the page has it: in its sections, which glide at a press.
      glide ? createElement(GlideScope, { ready: true, children: due }) : due,
      createElement(Toasts),
    );
  }
  flushSync(() => {
    root?.render(createElement(Shown));
  });
  /** The records as another tab changes them, the board reading them again. */
  const elsewhere = (records: ApplicationRecord[]) => {
    flushSync(() => {
      change(records);
    });
  };
  return { asked, elsewhere, untick };
}

const section = () => page.getByRole('region', { name: 'Next steps' });
const box = (words: string) => section().getByRole('checkbox', { name: words });
/** Ticks a step as a person does, by its row: the box itself is drawn, not shown. */
const tick = (words: string) => {
  const shown = box(words).element();
  return userEvent.click(shown.closest('label') ?? shown);
};

describe('the next steps due across applications', () => {
  it('lists each step not done with a day, soonest first, with its day and application', async () => {
    show(RECORDS);

    await expect
      .element(section().getByRole('listitem').first())
      .toHaveTextContent(`Write to the captainOverdue since ${spaced(day(15))} · Deck Officer`);
    expect(
      section()
        .getByRole('checkbox')
        .elements()
        .map((each) => each.closest('li')?.dataset['step']),
    ).toEqual(['s4', 's3', 's1']);
    await expect
      .element(box('Write to the captain'))
      .toHaveAccessibleDescription(`Overdue since ${day(15)}`);
    await expect.element(box('Post the signed form')).toHaveAccessibleDescription(`Due ${day(18)}`);
    // Today's and past days are the next thing to do: on the highlighter; a later one isn't.
    const fill = (words: string) =>
      getComputedStyle(section().getByText(words, { exact: true }).element()).backgroundColor;
    expect(fill(`Overdue since ${day(15)}`)).not.toBe(CLEAR);
    expect(fill('Due today')).not.toBe(CLEAR);
    expect(fill(`Due ${day(18)}`)).toBe(CLEAR);
    await expect
      .element(section().getByRole('link', { name: 'Harbour Pilot · Practice Studio' }))
      .toHaveAttribute('href', '#/applications/a');
    // A step with no day stays on its application's page only.
    expect(section().getByText('Ask about the rota').elements()).toHaveLength(0);
    // The page wasn't opened for it: the keyboard stays where the page puts it.
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps one ticked as done, takes it off with a toast, and “Undo” puts it back', async () => {
    const { asked } = show(RECORDS);

    await tick('Call the recruiter back');

    await expect.element(page.getByText('Next step done.')).toBeVisible();
    expect(box('Call the recruiter back').elements()).toHaveLength(0);
    expect(asked[0]?.[0]).toBe('b');
    expect(asked[0]?.[1]).toMatchObject({ id: 's3', doneAt: expect.any(Number) as number });
    // The next row takes focus in its place.
    await expect.element(box('Post the signed form')).toHaveFocus();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(box('Call the recruiter back')).toHaveFocus();
    expect(asked[1]?.[1]).not.toHaveProperty('doneAt');
  });

  it('keeps one ticked in its row a moment, ticked and struck through, before it leaves', async () => {
    const { asked } = show(RECORDS);
    const moments = holdMoments();

    await tick('Call the recruiter back');
    // Kept at once, and still in its row, ticked, its words struck through.
    await expect.poll(() => asked.length).toBe(1);
    await expect.element(box('Call the recruiter back')).toBeChecked();
    const words = section().getByText('Call the recruiter back', { exact: true }).element();
    expect(getComputedStyle(words).textDecorationLine).toBe('line-through');
    expect(page.getByText('Next step done.').elements()).toHaveLength(0);

    // Then it leaves, and the toast says so.
    await moments.pass();
    await expect.element(box('Call the recruiter back')).not.toBeInTheDocument();
    await expect.element(page.getByText('Next step done.')).toBeVisible();
  });

  it('fades one ticked out over its moment’s last 120ms, and not one unticked', async () => {
    await withMotion();
    show(RECORDS);
    holdMoments();

    await tick('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    expect(fadeOf(box('Call the recruiter back').element())).toEqual([
      { delay: 480, duration: 120, to: '0' },
    ]);

    await tick('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(fadeOf(box('Call the recruiter back').element())).toEqual([]);
  });

  it('keeps one unticked in its moment in its row, kept as not done, with nothing said', async () => {
    const { asked } = show(RECORDS);
    const moments = holdMoments();

    await tick('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    await tick('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();

    await moments.pass();
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(page.getByText('Next step done.').elements()).toHaveLength(0);
    expect(asked.at(-1)?.[1]).not.toHaveProperty('doneAt');
  });

  it('keeps one unticked in its moment in its row, focus on it, until the list has it so', async () => {
    const { untick } = show(RECORDS, { slowUnticks: true });
    const moments = holdMoments();
    const rows = () => section().getByRole('checkbox').elements().length;
    const shown = rows();

    await tick('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    await tick('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(rows()).toBe(shown);
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    // Kept, but not read back yet: still in its row.
    untick.saved();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(rows()).toBe(shown);
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    untick.read();
    await moments.pass();
    expect(rows()).toBe(shown);
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    await expect.element(box('Call the recruiter back')).toHaveFocus();
  });

  it('takes focus to the one before when the last is ticked', async () => {
    show(RECORDS);

    await tick('Post the signed form');

    await expect.element(box('Call the recruiter back')).toHaveFocus();
  });

  it('stays once the only one is ticked, saying so, with focus on its heading', async () => {
    show([record('c', { steps: [step('s5', 'Book the medical', '2026-12-17')] })]);

    await tick('Book the medical');

    await expect.element(section().getByRole('heading', { name: 'Next steps' })).toHaveFocus();
    await expect.element(section().getByText('Nothing else is due.')).toBeVisible();
    // "Undo" puts it back in the list, with focus on it.
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(box('Book the medical')).toHaveFocus();
    expect(section().getByText('Nothing else is due.').elements()).toHaveLength(0);
  });

  it('shows five, and the rest behind “Show all”, which says how many there are', async () => {
    show([
      record('d', {
        steps: Array.from({ length: 7 }, (_, at) =>
          step(`m${String(at)}`, `Step ${String(at + 1)}`, `2026-12-${String(17 + at)}`),
        ),
      }),
    ]);

    await expect.element(section().getByRole('checkbox').nth(4)).toBeVisible();
    expect(section().getByRole('checkbox').elements()).toHaveLength(5);
    await userEvent.click(section().getByRole('button', { name: 'Show all 7', exact: true }));
    expect(section().getByRole('checkbox').elements()).toHaveLength(7);
    await userEvent.click(section().getByRole('button', { name: 'Show fewer' }));
    expect(section().getByRole('checkbox').elements()).toHaveLength(5);
  });

  /** A step's row, by its words. */
  const rowOf = (words: string) => box(words).element().closest('li') ?? undefined;
  /** The first frame of each animation given, as the browser gives it: words. */
  const firstFrames = (animations: Animation[]) =>
    animations.map((animation) => {
      const [first] = (animation.effect as KeyframeEffect).getKeyframes();
      return { transform: first?.['transform'], opacity: first?.['opacity'] };
    });
  /** The first frame of each animation running on `element`. */
  const starts = (element: Element | undefined) => firstFrames(element?.getAnimations() ?? []);
  /**
   * Every animation started from now on, kept as it's made: a glide that has finished by the time a
   * test looks has left `getAnimations`, and a held moment's end gives the page 200ms, a glide's
   * own length, so on a slow run it had (the glide read 166ms in, 183ms in Firefox).
   */
  const keepAnimations = () => {
    const animate = vi.spyOn(Element.prototype, 'animate');
    return (element: Element | undefined) =>
      firstFrames(
        animate.mock.results.flatMap((made, at) =>
          made.type === 'return' && animate.mock.contexts[at] === element ? [made.value] : [],
        ),
      );
  };
  const seven = () => [
    record('d', {
      steps: Array.from({ length: 7 }, (_, at) =>
        step(`m${String(at)}`, `Step ${String(at + 1)}`, `2026-12-${String(17 + at)}`),
      ),
    }),
  ];

  it('closes its rows up behind one that leaves, and fades up the one that comes into the five', async () => {
    await withMotion();
    show(seven(), { glide: true });
    const moments = holdMoments();
    await expect.element(box('Step 5')).toBeInTheDocument();
    const gap =
      (rowOf('Step 2')?.getBoundingClientRect().top ?? 0) -
      (rowOf('Step 1')?.getBoundingClientRect().top ?? 0);

    await tick('Step 1');
    const startedOn = keepAnimations();
    await moments.pass();
    await expect.element(box('Step 1')).not.toBeInTheDocument();

    expect(startedOn(rowOf('Step 2'))).toEqual([
      { transform: `translate(0px, ${String(gap)}px)`, opacity: undefined },
    ]);
    expect(startedOn(rowOf('Step 6'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  });

  it('opens up for the rest at “Show all”, the press going down', async () => {
    await withMotion();
    show(seven(), { glide: true });
    const more = page.getByRole('button', { name: 'Show all 7', exact: true });
    await expect.element(more).toBeVisible();
    const gap =
      (rowOf('Step 2')?.getBoundingClientRect().top ?? 0) -
      (rowOf('Step 1')?.getBoundingClientRect().top ?? 0);

    await userEvent.click(more);

    expect(starts(rowOf('Step 7'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
    const press = page
      .getByRole('button', { name: 'Show fewer' })
      .element()
      .closest('[data-glide]');
    expect(starts(press ?? undefined)).toEqual([
      { transform: `translate(0px, ${String(-2 * gap)}px)`, opacity: undefined },
    ]);
  });

  it('isn’t there with none due', async () => {
    show([record('e', { steps: [step('s6', 'Ask about the rota')] })]);

    await expect.element(page.getByText('Ask about the rota')).not.toBeInTheDocument();
    expect(section().elements()).toHaveLength(0);
  });

  it('comes once one falls due while the page is open, and stays once it’s ticked', async () => {
    const none = [record('e', { steps: [step('s6', 'Ask about the rota')] })];
    const { elsewhere } = show(none);

    elsewhere([record('e', { steps: [step('s6', 'Ask about the rota', '2026-12-19')] })]);
    await expect.element(box('Ask about the rota')).toBeVisible();
    await tick('Ask about the rota');

    await expect.element(section().getByText('Nothing else is due.')).toBeVisible();
  });

  it('says a tick that can’t be kept, with its code, and leaves the step there', async () => {
    show(RECORDS, { failing: true });

    await tick('Call the recruiter back');

    await expect
      .element(section().getByText(/fillfree couldn’t save that step\. Try again\./))
      .toBeVisible();
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(page.getByText('Next step done.').elements()).toHaveLength(0);
  });

  it('opened for it with none due, leaves the keyboard alone when one falls due later', async () => {
    const { elsewhere } = show([record('e', { steps: [step('s6', 'Ask about the rota')] })], {
      opensHere: true,
    });

    elsewhere([record('e', { steps: [step('s6', 'Ask about the rota', '2026-12-19')] })]);
    await expect.element(box('Ask about the rota')).toBeVisible();
    expect(document.activeElement).toBe(document.body);
  });

  it('opened for it with none due, leaves the keyboard alone on a later visit to the page', async () => {
    show([record('e', { steps: [step('s6', 'Ask about the rota')] })], { opensHere: true });
    await expect.element(page.getByText('Ask about the rota')).not.toBeInTheDocument();
    // Its first showing settled: React runs its effects after the paint.
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Away to another page and back, in the same tab, the address still naming the section.
    root?.unmount();
    show(RECORDS, { opensHere: true });

    await expect.element(box('Write to the captain')).toBeVisible();
    expect(document.activeElement).toBe(document.body);
  });

  it('opened for it from a reminder, comes into view with the keyboard on its heading', async () => {
    // Whatever stands above it on the page, as the queue can.
    const above = document.createElement('div');
    above.style.height = '3000px';
    document.body.append(above);
    show(RECORDS, { opensHere: true });

    const heading = section().getByRole('heading', { name: 'Next steps' });
    await expect.element(heading).toHaveFocus();
    await expect.element(heading).toBeInViewport();
  });
});
