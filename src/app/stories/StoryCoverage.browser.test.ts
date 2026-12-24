import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { BankEntry, type StoryFields } from '../../bank/entry';
import { examplesFor, questionOn } from '../../questions/practice';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { seen } from '../../ui/components/row-ways.fixture';
import type { Live } from '../live';
import type { StoryChanges } from './changes';
import { StoriesPage } from './StoriesPage';

/* The common questions a made-up deck officer's stories cover, on the Stories page. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  history.replaceState(null, '', location.pathname + location.search);
});

const story = (id: string, label: string, kinds: string[], hidden = false) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    label,
    facts: [{ id: 'f1', text: label, confirmed: true }],
    questionKinds: ['a-time-when', ...kinds],
    private: hidden,
  });

const BANK = [
  story('s1', 'Brought the ferry in on one engine', ['lead']),
  story('s2', 'Trained the new deckhands on radar', ['helping', 'learning']),
  story('s3', 'Ran the winter lifeboat drill', ['helping']),
  story('s4', 'Missed the tide at the breakwater', ['mistake'], true),
];

const TOLD = 'The mate wanted to sail in the fog, and I asked we wait an hour. We did.';

/** Changes that save: what these tests look at is the coverage. */
const SAVED: StoryChanges = {
  themes: () => Promise.resolve(),
  private: () => Promise.resolve(),
  people: () => Promise.resolve(),
  exactFigures: () => Promise.resolve(),
  edit: () => Promise.resolve(),
  delete: () => Promise.resolve(),
  merge: () => Promise.resolve([]),
  restore: () => Promise.resolve(),
};

/**
 * The page over a bank that keeps what it's given and is read again, as the dashboard's is. What
 * it's given is in `given`, and `set` changes it as another tab would.
 */
function show(bank: readonly BankEntry[]) {
  let kept = bank;
  const given: StoryFields[] = [];
  const listeners = new Set<() => void>();
  const set = (next: readonly BankEntry[]) => {
    kept = next;
    flushSync(() => {
      for (const each of listeners) each();
    });
  };
  const stories: Live<readonly BankEntry[] | undefined> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => kept,
  };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(StoriesPage, {
        stories,
        stocking: {
          profile: () => Promise.resolve(undefined),
          find: () => Promise.resolve([]),
          hear: () => Promise.resolve(['asked we wait an hour', 'we did']),
          keep: (fields: StoryFields) => {
            given.push(fields);
            set([
              BankEntry.parse({ ...BANK[0], id: `new-${String(given.length)}`, ...fields }),
              ...kept,
            ]);
            return Promise.resolve();
          },
        },
        applications: {
          record: () => Promise.resolve(undefined),
          job: () => Promise.resolve(undefined),
        },
        changes: SAVED,
      }),
    );
  });
  return { given, set };
}

const covering = (count: number) =>
  page.getByRole('region', { name: `Common questions ${String(count)} of 7` });
/** A common question's card; the rows under "Your stories" name the questions too. */
const themeRow = (name: string) =>
  page
    .getByRole('region', { name: /^Common questions/ })
    .getByRole('listitem')
    .filter({ hasText: name });
const tellOne = (name: string) => themeRow(name).getByRole('button', { name: 'Tell one' });
/** The cards whose check pops as it comes, each with how long it waits its turn. */
const popping = () =>
  page
    .getByRole('region', { name: /^Common questions/ })
    .getByRole('listitem')
    .elements()
    .flatMap((card) =>
      (card.querySelector('[data-mark] svg')?.getAnimations() ?? []).map(
        (pop) =>
          `${card.querySelector('[data-mark] + span')?.textContent ?? ''} +${String(pop.effect?.getTiming().delay)}ms`,
      ),
    );
/** The bar's segments, which screen readers skip: each one's state, and which is filling in. */
const segments = (count: number) =>
  [...covering(count).element().querySelectorAll('[data-state]')].map((each) =>
    each.hasAttribute('data-filling')
      ? `${each.getAttribute('data-state') ?? ''} filling`
      : (each.getAttribute('data-state') ?? ''),
  );

describe('the common questions the stories cover', () => {
  it('keeps each card’s marker level with its name’s first line, one line or two', async () => {
    show(BANK);
    const region = page.getByRole('region', { name: /^Common questions/ });
    await expect.element(region).toBeVisible();
    // One card across, narrow enough that the longest name wraps.
    (region.element() as HTMLElement).style.width = '240px';

    for (const [name, lines] of [
      ['Something you’re proud of', 2],
      ['A tight deadline', 1],
    ] as const) {
      const card = themeRow(name).element();
      const marker = card.querySelector('[data-mark][aria-hidden="true"]');
      const words = card.querySelector('[id$="-name"]');
      if (marker === null || words === null) throw new Error(`No marker or name on ${name}.`);
      const range = document.createRange();
      range.selectNodeContents(words);
      const boxes = [...range.getClientRects()];
      expect(new Set(boxes.map(({ top }) => Math.round(top))).size, name).toBe(lines);
      const [first] = boxes;
      if (first === undefined) throw new Error(`No line on ${name}.`);
      const mark = marker.getBoundingClientRect();
      const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
      expect(Math.abs(middle(mark) - middle(first)), name).toBeLessThanOrEqual(1);
    }
  });

  it('puts the next to tell first, twice as wide, so seven cards fill their rows at any width', async () => {
    // A disagreement covered, so the next is the second in the list's order.
    show([story('s5', 'Turned back for the fog', ['disagreement']), ...BANK]);
    const region = page.getByRole('region', { name: /^Common questions/ });
    await expect.element(region).toBeVisible();
    const cards = () => [...region.element().querySelectorAll('li')];
    expect(cards().map((card) => card.querySelector('[id$="-name"]')?.textContent)).toEqual([
      'A mistake',
      'A disagreement',
      'Taking the lead',
      'Learning fast',
      'A tight deadline',
      'Something you’re proud of',
      'Helping someone',
    ]);
    // The bar counts what's covered, from the left, beside the count on the title's line at its
    // own width, not across the cards, where a segment would seem to stand for the card under it.
    expect(segments(4)).toEqual([
      'done',
      'done',
      'done',
      'done',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    const title = page.getByRole('heading', { name: 'Common questions 4 of 7' }).element();
    const chip = title.lastElementChild?.getBoundingClientRect();
    const bar = covering(4).element().querySelector('[data-state]')?.parentElement;
    if (chip === undefined || bar === null || bar === undefined)
      throw new Error('No count or bar.');
    const { left, width, top, bottom } = bar.getBoundingClientRect();
    expect(left).toBeGreaterThan(chip.right);
    expect(width).toBe(141);
    expect((top + bottom) / 2).toBeCloseTo((chip.top + chip.bottom) / 2, 0);

    // Four across, two or one: each row ends at the list's edge, never short of it.
    for (const [width, rows] of [
      [1000, 2],
      [700, 4],
      [400, 7],
    ] as const) {
      (region.element() as HTMLElement).style.width = `${String(width)}px`;
      const list = region.element().querySelector('ul')?.getBoundingClientRect();
      const boxes = cards().map((card) => card.getBoundingClientRect());
      const tops = [...new Set(boxes.map(({ top }) => Math.round(top)))];
      expect(tops, `${String(width)}px`).toHaveLength(rows);
      for (const top of tops) {
        const right = Math.max(
          ...boxes.filter((box) => Math.round(box.top) === top).map((box) => box.right),
        );
        expect(Math.abs(right - (list?.right ?? 0)), `${String(width)}px`).toBeLessThanOrEqual(1);
      }
      // The first twice as wide as the others, gap and all, where there's more than one across.
      const [first, second] = boxes;
      if (first === undefined || second === undefined) throw new Error('No cards.');
      expect(first.width > second.width * 1.5, `${String(width)}px`).toBe(rows < 7);
    }
  });

  it('marks the next to tell with a band of the highlighter inside its own edge, in both themes', async () => {
    show(BANK);
    const region = page.getByRole('region', { name: /^Common questions/ });
    await expect.element(region).toBeVisible();
    const [next, open] = [...region.element().querySelectorAll('li')];
    if (next === undefined || open === undefined) throw new Error('No cards.');
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset['theme'] = theme;
      // Its edge as every card's, so it's drawn as one of them; the yellow a 2px band inside it,
      // as a yellow line alone all but goes on white.
      expect(getComputedStyle(next).borderTopColor, theme).toBe(
        getComputedStyle(open).borderTopColor,
      );
      expect(getComputedStyle(next).boxShadow, theme).toBe(
        'rgb(255, 228, 92) 0px 0px 0px 2px inset',
      );
      expect(getComputedStyle(open).boxShadow, theme).toBe('none');
    }
    delete document.documentElement.dataset['theme'];
  });

  it('shows each covered one’s newest story, private ones apart, and offers “Tell one” where none is', async () => {
    show(BANK);
    await expect
      .element(covering(3))
      .toHaveTextContent(
        'Common questions3 of 7' +
          'What interviewers and forms ask about most. With a story on each, fillfree has one to ' +
          'answer from. Private stories aren’t used.' +
          'A disagreementNextYou and a teammate saw it differentlyTell one' +
          'A mistake1 private storyTell one' +
          'Taking the leadBrought the ferry in on one engine' +
          'Learning fastTrained the new deckhands on radar' +
          'A tight deadlineA launch with days to spareTell one' +
          'Something you’re proud ofSomething you built that people useTell one' +
          'Helping someoneTrained the new deckhands on radarand 1 more',
      );
    // Each "Tell one" is named by its theme for a screen reader.
    await expect.element(tellOne('A mistake')).toHaveAccessibleDescription('A mistake');
    // A covered one's story opens from it.
    await expect
      .element(themeRow('Taking the lead').getByRole('link'))
      .toHaveAttribute('href', '#/stories/s1');
    // A segment a question, the covered ones filled from the left, and nothing filling on
    // arrival.
    expect(segments(3)).toEqual([
      'done',
      'done',
      'done',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
  });

  it('keeps the next one’s “Tell one” in sight, and shows the others only on their card’s hover or focus', async () => {
    show(BANK);
    await expect.element(covering(3)).toBeVisible();
    const shown = (name: string) => seen(tellOne(name).element());
    // Each card's "Tell one" fades as the pointer leaves it, so every card's is waited for, not
    // the first's alone: here the pointer starts on one, as a test before can leave it.
    await userEvent.hover(themeRow('A mistake'));
    await expect.poll(() => shown('A mistake')).toBe(1);
    await userEvent.hover(page.getByRole('heading', { name: 'Common questions 3 of 7' }));
    await expect
      .poll(() => ['A tight deadline', 'A mistake', 'A disagreement'].map(shown))
      .toEqual([0, 0, 1]);

    await userEvent.hover(themeRow('A tight deadline'));
    await expect.poll(() => [shown('A tight deadline'), shown('A mistake')]).toEqual([1, 0]);

    await userEvent.hover(page.getByRole('heading', { name: 'Common questions 3 of 7' }));
    tellOne('A mistake').element().focus();
    await expect.poll(() => shown('A mistake')).toBe(1);
  });

  it('changes as a story on a theme is kept, made private or deleted', async () => {
    const { set } = show(BANK);
    await expect.element(covering(3)).toBeVisible();
    set(BANK.map((each) => (each.id === 's1' ? { ...each, private: true } : each)));
    await expect
      .element(themeRow('Taking the lead'))
      .toHaveTextContent('Taking the lead1 private storyTell one');
    await expect.element(covering(2)).toBeVisible();
    set(BANK.filter(({ id }) => id !== 's1'));
    await expect
      .element(themeRow('Taking the lead'))
      .toHaveTextContent('Taking the leadYou took charge when no one else didTell one');
    set([story('s5', 'Turned back for the fog', ['disagreement', 'proud']), ...BANK]);
    await expect.element(covering(5)).toBeVisible();
    await expect
      .element(themeRow('A disagreement'))
      .toHaveTextContent('A disagreementTurned back for the fog');
  });

  it('asks a theme’s question with “Tell one”, and a story kept there covers it', async () => {
    const { given } = show(BANK);
    await tellOne('A disagreement').click();

    // In place of the section: the one question, with examples, and no "1 of 1" or skipping.
    const question = questionOn('disagreement') ?? '';
    await expect.element(page.getByRole('heading', { name: question })).toHaveFocus();
    await expect.element(page.getByText(examplesFor(question))).toBeVisible();
    await expect
      .element(page.getByRole('region', { name: 'Common questions', exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Tell one' }).first())
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: 'Skip this one' }))
      .not.toBeInTheDocument();

    await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    expect(given).toHaveLength(1);
    expect(given[0]?.questionKinds).toEqual(['a-time-when', 'disagreement']);
    expect(given[0]?.facts.map(({ text }) => text)).toEqual(['asked we wait an hour', 'we did']);
    // Back, covered now, with focus on the title, as its "Tell one" is gone.
    await expect
      .element(page.getByRole('heading', { name: 'Common questions 4 of 7' }))
      .toHaveFocus();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Kept a story about a disagreement.' }))
      .toBeVisible();
    await expect
      .element(themeRow('A disagreement'))
      .toHaveTextContent('A disagreementAsked we wait an hour');
    // "Next" moves on to the first still open, whose card comes first now, and the bar's fourth
    // segment, the one the count has just gained, fills in.
    expect(segments(4)).toEqual([
      'done',
      'done',
      'done',
      'done filling',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    // It fills an empty slot: no segment was the next one's, so none was yellow to start from.
    const filling = covering(4).element().querySelector('[data-filling]');
    if (filling === null) throw new Error('Nothing fills in.');
    expect(getComputedStyle(filling).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    await expect
      .element(themeRow('A mistake'))
      .toHaveTextContent('A mistakeNext1 private storyTell one');

    // A story opened from its card and back: that's no way in ending, so nothing fills in again.
    await themeRow('Taking the lead').getByRole('link').click();
    await page.getByRole('link', { name: 'Back to your stories' }).click();
    await expect.element(covering(4)).toBeVisible();
    expect(segments(4)).not.toContain('done filling');
  });

  it('fills in a question covered by a way in finished after a story was opened over it', async () => {
    show(BANK);
    await tellOne('A disagreement').click();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
    location.hash = '#/stories/s1';
    await expect.element(page.getByRole('link', { name: 'Back to your stories' })).toBeVisible();
    location.hash = '#/stories';
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    await expect.element(covering(4)).toBeVisible();
    // The fourth, the one the count has just gained.
    expect(segments(4)[3]).toBe('done filling');
  });

  it('fills in the bar’s newest segment when a way in covers a card, wherever that card is', async () => {
    show(BANK);
    await userEvent.hover(themeRow('A tight deadline'));
    await tellOne('A tight deadline').click();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    await expect.element(covering(4)).toBeVisible();
    // The fifth card is covered now, the first is still the next one, and the bar fills its
    // fourth segment all the same.
    expect(segments(4)).toEqual([
      'done',
      'done',
      'done',
      'done filling',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
  });

  it('keeps nothing where it’s left, with focus back on its “Tell one”', async () => {
    const { given } = show(BANK);
    // Its card first, as a pointer does, so its "Tell one" shows and takes the press.
    await userEvent.hover(themeRow('A tight deadline'));
    await tellOne('A tight deadline').click();
    await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
    await page.getByRole('button', { name: 'Cancel' }).click();

    await expect.element(tellOne('A tight deadline')).toHaveFocus();
    await expect.element(covering(3)).toBeVisible();
    expect(given).toEqual([]);
    expect(segments(3)).not.toContain('done filling');
  });

  it('shows each question a round covered on the way back, its segment filling and its check popping in turn', async () => {
    await withMotion();
    show(BANK);
    expect(popping()).toEqual([]);
    await page.getByRole('button', { name: 'Bring one in' }).click();
    await page.getByRole('menuitem', { name: 'Interview practice' }).click();
    for (const question of [/disagreed/, /went wrong/]) {
      await expect.element(page.getByRole('heading', { name: question })).toBeVisible();
      await page.getByRole('textbox', { name: 'What happened?' }).fill(TOLD);
      await page.getByRole('button', { name: 'Next' }).click();
      await page.getByRole('button', { name: 'These are right' }).click();
    }
    await page.getByRole('button', { name: 'Done for now' }).click();

    await expect.element(covering(5)).toBeVisible();
    expect(segments(5)).toEqual([
      'done',
      'done',
      'done',
      'done filling',
      'done filling',
      'upcoming',
      'upcoming',
    ]);
    expect(popping()).toEqual(['A disagreement +0ms', 'A mistake +100ms']);
  });

  it('shows one covered on a story’s own page the first time it can, and nothing for a story left as it was', async () => {
    await withMotion();
    const { set } = show(BANK);
    const back = page.getByRole('link', { name: 'Back to your stories' });
    await themeRow('Taking the lead').getByRole('link').click();
    await expect.element(back).toBeVisible();
    // Its "Good for questions about" gains one, and the bank is read again.
    set([
      story('s1', 'Brought the ferry in on one engine', ['lead', 'deadline']),
      ...BANK.slice(1),
    ]);
    await back.click();

    await expect.element(covering(4)).toBeVisible();
    expect(segments(4)[3]).toBe('done filling');
    expect(popping()).toEqual(['A tight deadline +0ms']);

    await themeRow('Taking the lead').getByRole('link').click();
    await back.click();
    await expect.element(covering(4)).toBeVisible();
    expect(segments(4)).not.toContain('done filling');
    expect(popping()).toEqual([]);
  });
});
