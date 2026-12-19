import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';
import { RunSaid } from './RunSaid';
import { withMotion } from '../../ui/browser-test-motion';

/*
 * The side panel's bar beside a form counts its fields: in each section's segment, the share
 * that's filled, and before a run the share one will fill, as "Ready to fill" counts them.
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

/** The bar's segments, over the steps they stand for, shown or making way for a card. */
const segments = () => {
  const steps = document.querySelector('[aria-label="The form’s sections"]');
  return [...(steps?.parentElement?.previousElementSibling?.children ?? [])];
};

/** How much of each segment its layers cover, as drawn: what's ready (from what's done), then what's done. */
const covered = () =>
  segments().map((segment) => {
    const whole = segment.getBoundingClientRect();
    return [...segment.children].map((layer) => {
      const drawn = layer.getBoundingClientRect();
      // Each from the segment's left edge.
      expect(drawn.left).toBeCloseTo(whole.left, 0);
      return Math.round((drawn.width / whole.width) * 100) / 100;
    });
  });

describe('the side panel’s bar beside a form', () => {
  it('before a run, draws the share a run will fill in each section as a line', async () => {
    await beside();
    await expect
      .element(page.getByRole('status').first())
      .toHaveTextContent('Ready to fill 3 of 5 fields.');
    expect(covered()).toEqual([
      [0.75, 0],
      [0, 0],
    ]);
    const [first, second] = segments();
    const [ready, done] = first?.children ?? [];
    if (first === undefined || second === undefined || ready === undefined || done === undefined)
      throw new Error('No segments.');
    // In the done colour, told from done by its height: a line through the middle, 2px tall.
    expect(getComputedStyle(ready).backgroundColor).toBe('rgb(43, 59, 255)');
    expect(getComputedStyle(done).backgroundColor).toBe('rgb(43, 59, 255)');
    const slot = first.getBoundingClientRect();
    const band = ready.getBoundingClientRect();
    expect(band.height).toBe(2);
    expect(band.top - slot.top).toBeCloseTo(slot.bottom - band.bottom, 5);
    // The rest of it, and the section with nothing ready, is an empty slot: a ring at 3:1.
    const { boxShadow, backgroundColor } = getComputedStyle(second);
    expect(backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(boxShadow).toBe('rgb(128, 132, 158) 0px 0px 0px 1.5px inset');
  });

  it('puts the ready line’s count on the highlighter, and nothing once it’s filled', async () => {
    const made = await beside();
    const line = page.getByRole('status').first();
    await expect.element(line).toHaveTextContent('Ready to fill 3 of 5 fields.');
    const marks = () => [...line.element().querySelectorAll('span')];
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

  it('once filled, the share that’s done, and nothing more shown as ready', async () => {
    const made = await beside();
    await made.app.fill();
    await settled();
    await expect
      .element(page.getByRole('status').first())
      .toHaveTextContent('Filled 3 of 5 fields. 2 left for you.');
    // Done grows from the left as it fills.
    await expect.poll(covered, { timeout: 2000 }).toEqual([
      [0.75, 0.75],
      [0, 0],
    ]);
  });

  it('once filled, each section with anything left says how much, adding up to the line, and where the form needs none of it, that it’s optional', async () => {
    const made = await beside(
      FORM().map((each) => (each.id === 'e4' ? { ...each, required: true } : each)),
    );
    const rows = page.getByRole('list', { name: 'The form’s sections' }).getByRole('listitem');
    // Not before a run: the bar says what's ready.
    await expect.element(rows.nth(1)).toBeVisible();
    expect(rows.elements().map((row) => row.textContent)).toEqual([
      'Contact details, to do',
      'Questions, to do',
    ]);

    await made.app.fill();
    await settled();
    await expect
      .element(page.getByRole('status').first())
      .toHaveTextContent('Filled 3 of 5 fields. 2 left for you.');
    // While a card asks, they make way for it; once none does, they're back.
    await expect.element(page.getByText('One for you')).toBeVisible();
    expect(rows.elements()).toEqual([]);
    const skip = page.getByRole('button', { name: 'Skip' });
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

  it('brings the rows back as the last card goes, its ticks not popping again', async () => {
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
    await page.getByRole('button', { name: 'Skip' }).click();
    await settled();
    await expect.element(page.getByRole('list', { name: 'The form’s sections' })).toBeVisible();
    // Back as they were: the tick's pop over, not played again.
    const moving = list()
      ?.getAnimations({ subtree: true })
      .filter((each) => each.playState === 'running');
    expect(moving).toEqual([]);
  });
});
