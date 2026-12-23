import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';
import { RunSaid } from './RunSaid';
import { withMotion } from '../../ui/browser-test-motion';
import { fadedAround, heldAt } from '../../ui/components/paper.fixture';
import { ticksIn } from '../../ui/components/ticks.fixture';

/*
 * Beside a form, each section's marker is its progress (DESIGN 7, "The form's steps carry its
 * progress"): a ring, its fields done as an arc of the done colour, the person's as an arc of the
 * highlighter, the rest its empty track. No bar over them.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const READY = { state: { is: 'ready' }, title: TITLE } as const;
const agent: AgentPanel = {
  shown: () => READY,
  subscribe: () => () => undefined,
  apply: () => undefined,
  again: () => undefined,
  carryOn: () => undefined,
  stop: () => undefined,
  notAllowed: () => undefined,
  back: () => undefined,
  asked: () => undefined,
  show: () => Promise.resolve(false),
  put: () => undefined,
  tookOut: () => undefined,
};

/**
 * Four contact details, three of which the profile fills (it has no phone), and a question for
 * their AI: the first section three quarters ready, the second not at all.
 */
const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Last name'),
  field('e3', 'Email', { kind: 'email' }),
  field('e4', 'Phone', { kind: 'tel' }),
  field('e5', 'What draws you to working on the water?', { kind: 'longText' }),
];

/** The side panel at its narrowest, beside the form. */
async function beside(form = FORM()) {
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address: 'https://job-boards.greenhouse.io/harbourferries/jobs/4417702',
  };
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, agent, onAddResume: () => undefined }),
    );
  });
  await settled();
  return made;
}

const rows = () => page.getByRole('list', { name: 'The form’s sections' }).getByRole('listitem');

/** Each row's ring as drawn: its done arc's length, and the person's arc's length and start. */
const rings = () =>
  rows()
    .elements()
    .map((row) => {
      const [, theirs, done] = [...row.querySelectorAll('circle')];
      if (theirs === undefined || done === undefined) return 'no ring';
      const length = (arc: Element) => getComputedStyle(arc).strokeDasharray.split(/[ ,]+/u)[0];
      return `done ${length(done) ?? ''}, theirs ${length(theirs) ?? ''} from ${getComputedStyle(theirs).strokeDashoffset}`;
    });

describe('the side panel’s steps beside a form', () => {
  it('ticks the line’s counts as an answer lands, what’s filled up and what’s left down', async () => {
    await withMotion();
    const made = await beside();
    await made.app.fill();
    await settled();
    const line = page.getByRole('status').first();
    await expect.element(line).toHaveTextContent('Filled 3 of 5 fields. 2 left for you.');
    expect(ticksIn(line.element())).toEqual([
      ['3', undefined],
      ['5', undefined],
      ['2', undefined],
    ]);

    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '07700 900123');
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));

    await expect.element(line).toHaveTextContent('Filled 4 of 5 fields. 1 left for you.');
    expect(ticksIn(line.element())).toEqual([
      ['4', 'up'],
      ['5', undefined],
      ['1', 'down'],
    ]);
  });

  it('before a run, rings each section with the person’s fields on the highlighter, and no bar', async () => {
    await beside();
    await expect
      .element(page.getByRole('status').first())
      .toHaveTextContent('Ready to fill 3 of 5 fields.');
    // The phone the profile hasn't, a quarter of the contact details; the question, all of its.
    expect(rings()).toEqual(['done 0px, theirs 25px from 0px', 'done 0px, theirs 100px from 0px']);
    expect(
      rows()
        .elements()
        .map((row) => row.textContent),
    ).toEqual(['Contact details, to do, 1 for you', 'Questions, to do, 1 for you']);
    const [track, theirs, done] = [...(rows().elements()[0]?.querySelectorAll('circle') ?? [])];
    if (track === undefined || theirs === undefined || done === undefined)
      throw new Error('no ring');
    // One code: done in the done colour, the person's on the highlighter, over a track as thick
    // as they are, so it reads as a ring filling, not a radio button.
    expect(getComputedStyle(done).stroke).toBe('rgb(43, 59, 255)');
    expect(getComputedStyle(theirs).stroke).toBe('rgb(255, 228, 92)');
    expect(getComputedStyle(track).stroke).toBe('rgb(201, 204, 220)');
    expect(getComputedStyle(track).strokeWidth).toBe(getComputedStyle(done).strokeWidth);
    // No bar over the rows.
    const list = page.getByRole('list', { name: 'The form’s sections' }).element();
    expect(list.parentElement?.previousElementSibling).toBeNull();
  });

  it('puts the ready line’s count on the highlighter, and nothing once it’s filled', async () => {
    const made = await beside();
    const line = page.getByRole('status').first();
    await expect.element(line).toHaveTextContent('Ready to fill 3 of 5 fields.');
    // What's on the highlighter: a span with its band behind it. The line's counts are spans too.
    const marks = () =>
      [...line.element().querySelectorAll('span')].filter(
        (span) => getComputedStyle(span, '::before').backgroundColor === 'rgb(255, 228, 92)',
      );
    expect(marks().map(({ textContent }) => textContent)).toEqual(['3 of 5']);
    const [mark] = marks();
    expect(mark && getComputedStyle(mark, '::before').backgroundColor).toBe('rgb(255, 228, 92)');
    expect(mark && getComputedStyle(mark).color).toBe('rgb(14, 15, 26)');

    await made.app.fill();
    await settled();
    await expect.element(line).toHaveTextContent('Filled 3 of 5 fields. 2 left for you.');
    expect(marks()).toEqual([]);
  });

  it('keeps the count on the highlighter whole where the line wraps', () => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(RunSaid, {
          said: 'Ready to fill 15 of 16 fields from Harbour work, and add 2 jobs.',
          marked: '15 of 16',
        }),
      );
    });
    const mark = host.querySelector('span');
    // At every width a panel's line can take and narrower, the band is drawn as one piece.
    const split = [];
    for (let width = 80; width <= 320; width += 2) {
      host.style.width = `${String(width)}px`;
      if ((mark?.getClientRects().length ?? 0) !== 1) split.push(width);
    }
    expect(split).toEqual([]);
  });

  it('once filled, each ring’s done arc grows to its share, the rest the person’s', async () => {
    const made = await beside();
    await made.app.fill();
    await settled();
    await expect
      .element(page.getByRole('status').first())
      .toHaveTextContent('Filled 3 of 5 fields. 2 left for you.');
    const skip = page.getByRole('button', { name: 'Skip' });
    while (skip.query() !== null) {
      await skip.click();
      await settled();
    }
    // Done grows from the top as it fills; what's left after it is the person's.
    await expect
      .poll(rings, { timeout: 2000 })
      .toEqual(['done 75px, theirs 25px from -75px', 'done 0px, theirs 100px from 0px']);
  });

  it('once filled, each section with anything left says how much, adding up to the line, and where the form needs none of it, that it’s optional', async () => {
    const made = await beside(
      FORM().map((each) => (each.id === 'e4' ? { ...each, required: true } : each)),
    );
    const rows = page.getByRole('list', { name: 'The form’s sections' }).getByRole('listitem');
    // Before a run, what's the person's in each.
    await expect.element(rows.nth(1)).toBeVisible();
    expect(rows.elements().map((row) => row.textContent)).toEqual([
      'Contact details, to do, 1 for you',
      'Questions, to do, 1 for you',
    ]);

    await made.app.fill();
    await settled();
    await expect
      .element(page.getByRole('status').first())
      .toHaveTextContent('Filled 3 of 5 fields. 2 left for you.');
    // While a card asks they stay, its section the current one (DESIGN 7, "The rows stay while a
    // card asks"). The card that comes as the fill ends rises once their rings have grown.
    await expect.element(page.getByText('One for you')).toBeVisible();
    expect(rows.elements().map((row) => row.textContent)).toEqual([
      'Contact details, now, 1 left',
      'Questions, to do, 1 left, optional',
    ]);
    const card = () => page.getByRole('region', { name: /^One for you/ }).element().parentElement;
    expect(card()?.dataset['at']).toBe('5');
    const skip = page.getByRole('button', { name: 'Skip' });
    await skip.click();
    await settled();
    // The next card comes as the one before goes, at once, its section now the current one.
    await expect
      .poll(() => rows.elements().map((row) => row.textContent))
      .toEqual(['Contact details, to do, 1 left', 'Questions, now, 1 left, optional']);
    expect(card()?.dataset['at']).toBeUndefined();
    while (skip.query() !== null) {
      await skip.click();
      await settled();
    }
    await expect
      .poll(() => rows.elements().map((row) => row.textContent))
      .toEqual(['Contact details, now, 1 left', 'Questions, to do, 1 left, optional']);
    // At the row's end, on the line of its name.
    const row = rows.nth(0).element().getBoundingClientRect();
    const note = rows.nth(0).element().lastElementChild?.getBoundingClientRect();
    if (note === undefined) throw new Error('no note on the row');
    expect(note.right).toBeCloseTo(row.right, 0);
    expect(Math.abs(note.top + note.height / 2 - (row.top + row.height / 2))).toBeLessThan(2);
  });

  it('brings the next card in whole over the dark panel, only what’s on it fading in', async () => {
    await withMotion();
    document.documentElement.dataset['theme'] = 'dark';
    try {
      const made = await beside();
      await made.app.fill();
      await settled();
      await expect.element(page.getByText('One for you')).toBeVisible();
      await page.getByRole('button', { name: 'Skip' }).click();
      const region = page.getByRole('region', { name: /^One for you/ });
      await expect.element(region).toBeVisible();
      const card = region.element();
      const room = card.parentElement;
      if (!room) throw new Error('No card.');
      // A little way in: the card whole, rising, its words on their way, never the panel's navy
      // through it.
      heldAt(room, 60);
      expect(fadedAround(card)).toEqual([]);
      expect(getComputedStyle(room).transform).not.toBe('none');
      const title = card.firstElementChild;
      if (!title) throw new Error('No title.');
      expect(Number(getComputedStyle(title).opacity)).toBeLessThan(1);
    } finally {
      delete document.documentElement.dataset['theme'];
    }
  });

  it('gives the next card’s question focus as it rises in after “Skip”', async () => {
    await withMotion();
    const made = await beside();
    await made.app.fill();
    await settled();
    await expect.element(page.getByText('One for you')).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
    const region = page.getByRole('region', { name: /^One for you/ });
    await expect.element(region.getByRole('heading')).toHaveFocus();
  });

  it('keeps the rows as the last card goes, its ticks not popping again', async () => {
    await withMotion();
    // Contact details the profile fills whole, and a question for a card.
    const made = await beside(FORM().filter((each) => each.id !== 'e4'));
    await made.app.fill();
    await settled();
    await expect.element(page.getByText('One for you')).toBeVisible();
    const list = () => document.querySelector('[aria-label="The form’s sections"]');
    // Contact details' tick popped as it was done; let it finish.
    await Promise.all(
      (list()?.getAnimations({ subtree: true }) ?? []).map(async (each) => each.finished),
    );
    await expect.element(page.getByRole('list', { name: 'The form’s sections' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
    await settled();
    await expect.element(page.getByRole('list', { name: 'The form’s sections' })).toBeVisible();
    // As they were: the tick's pop over, not played again.
    const moving = list()
      ?.getAnimations({ subtree: true })
      .filter((each) => each.playState === 'running');
    expect(moving).toEqual([]);
    // A section with nothing left is the checked disc, not a ring.
    expect(rings()[0]).toBe('no ring');
    expect(rows().elements()[0]?.querySelector('path')).not.toBeNull();
  });
});
