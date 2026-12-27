import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { ticksIn } from '../../ui/components/ticks.fixture';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import { field, panel, settled, TITLE } from './application-world';
import type { Saving } from './saving';

/*
 * While a card asks, the head over it folds to a line and a bar, so the question has the panel's
 * room (DESIGN 7, "A question gets the panel's room").
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** Four contact details, three of which the profile fills, and a question for a card. */
const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Last name'),
  field('e3', 'Email', { kind: 'email' }),
  field('e4', 'Phone', { kind: 'tel' }),
  field('e5', 'What draws you to working on the water?', { kind: 'longText' }),
];

/** Nothing kept, and nothing saved in the test. */
const saving: Saving = {
  keptAt: () => Promise.resolve(undefined),
  keepWhy: () => Promise.resolve(true),
  whyAt: () => Promise.resolve(undefined),
  save: () => new Promise(() => undefined),
};

async function beside(form = FORM(), width = 480) {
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
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, saving, onAddResume: () => undefined }),
    );
  });
  await settled();
  return made;
}

const heading = () => page.getByRole('heading', { level: 1 });
const card = () => page.getByRole('region', { name: /^One for you/ });
const skip = () => page.getByRole('button', { name: 'Skip' });
const save = () => page.getByRole('button', { name: 'Save this job' });
const list = () => page.getByRole('list', { name: 'The form’s sections' });
const parts = () => list().getByRole('listitem').elements();
const wide = (of: Element | null | undefined) => of?.getBoundingClientRect().width ?? Number.NaN;
const topOf = (of: Element) => of.getBoundingClientRect().top;

describe('the panel’s head while a card asks', () => {
  it('is one line with how far the form is, and one bar, each section as wide as its fields', async () => {
    const made = await beside();
    const before = topOf(list().element()) - topOf(heading().element());
    await made.app.fill();
    await settled();
    await expect.element(card()).toBeVisible();

    // The job, its company and the count on one line, the bar close under it, then the card.
    const far = page.getByText('3 of 5 filled');
    await expect.element(far).toBeVisible();
    const name = heading().element();
    expect(getComputedStyle(name).fontSize).toBe('14px');
    expect(Math.abs(topOf(far.element()) - topOf(name))).toBeLessThan(3);
    expect(topOf(list().element()) - topOf(name)).toBeLessThan(before / 3);
    const line = name.closest('header')?.getBoundingClientRect().bottom ?? Number.NaN;
    expect(topOf(list().element()) - line).toBeCloseTo(8, 0);
    expect(topOf(card().element()) - topOf(name)).toBeLessThan(60);

    // Four contact details to one question: four times as wide.
    const [details, questions] = parts();
    expect(wide(details) / wide(questions)).toBeCloseTo(4, 1);
    // Three of the four done, from the left, and the fourth theirs after it, to the end.
    const [theirs, done] = details?.children ?? [];
    expect(wide(done) / wide(details)).toBeCloseTo(0.75, 2);
    expect(wide(theirs) / wide(details)).toBeCloseTo(1, 2);
    if (done === undefined || theirs === undefined) throw new Error('no fills');
    expect(getComputedStyle(done).backgroundColor).toBe('rgb(43, 59, 255)');
    expect(getComputedStyle(theirs).backgroundColor).toBe('rgb(255, 228, 92)');
    expect(document.elementFromPoint(done.getBoundingClientRect().left + 20, topOf(done) + 2)).toBe(
      done,
    );
  });

  it('counts an answer on its line, and is the full head again once no card asks', async () => {
    await withMotion();
    const made = await beside();
    await made.app.fill();
    await expect.element(card()).toBeVisible();
    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '07700 900123');
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    const far = page.getByText('4 of 5 filled');
    await expect.element(far).toBeVisible();
    expect(ticksIn(far.element())).toEqual([
      ['4', 'up'],
      ['5', undefined],
    ]);

    await expect.element(card().getByRole('heading')).toHaveTextContent(FORM()[4]?.label ?? '');
    // Kept as each is made: one that's over by the time it's looked for has left `getAnimations`.
    const animate = vi.spyOn(Element.prototype, 'animate');
    await skip().click();
    await expect.element(card()).not.toBeInTheDocument();
    await expect.element(heading()).toHaveFocus();
    expect(getComputedStyle(heading().element()).fontSize).toBe('26px');
    expect(far.query()).toBeNull();
    const said = page.getByText('Filled 4 of 5 fields. 1 left for you.');
    await expect.element(said).toBeVisible();
    // Only heard till now, it comes in where it is, not down from the top of the panel.
    const row = said.element().closest('[data-glide-rows] > *');
    const moves = animate.mock.results.filter((_, at) => animate.mock.contexts[at] === row);
    expect(
      moves.map(({ value }) => ((value as Animation).effect as KeyframeEffect).getKeyframes()[0]),
    ).toMatchObject([{ opacity: '0.4' }]);
  });

  it('waits till a fill has been seen finished, then makes way for its question in one go', async () => {
    await withMotion();
    const made = await beside();
    // Each frame from the fill's end: the head's size, whether the card is there, and how far the
    // sections are faded in.
    const frames: { at: number; size: string; card: boolean; rows: string }[] = [];
    let watching = true;
    const watch = () => {
      const title = heading().query();
      const rows = list().query()?.parentElement;
      if (title !== null && rows !== null && rows !== undefined) {
        frames.push({
          at: performance.now(),
          size: getComputedStyle(title).fontSize,
          card: card().query() !== null,
          rows: getComputedStyle(rows).opacity,
        });
      }
      if (watching) requestAnimationFrame(watch);
    };
    await made.app.fill();
    watch();
    const ended = performance.now();
    await expect.element(card()).toBeVisible();
    await new Promise((done) => setTimeout(done, 100));
    watching = false;

    const asked = frames.findIndex((frame) => frame.card);
    expect(asked).toBeGreaterThan(0);
    // The run's end is told to the panel as `fill` answers, so this is within a frame or two of it.
    expect((frames[asked]?.at ?? 0) - ended).toBeGreaterThan(400);
    // Folded with the card, on the same frame: never one without the other.
    expect(frames.every((frame) => frame.card === (frame.size === '14px'))).toBe(true);
    // Till then the rows are as the run left them, not faded in afresh.
    expect(frames.slice(0, asked).every((frame) => frame.rows === '1')).toBe(true);
  });

  it('has “Save this job” under what fillfree did, not in the head', async () => {
    const made = await beside();
    await expect.element(save()).toBeVisible();
    expect(save().element().closest('header')).not.toBeNull();
    await made.app.fill();
    await settled();
    await expect.element(card()).toBeVisible();
    await expect.element(save()).toBeVisible();
    expect(save().element().closest('header')).toBeNull();
    const undo = page.getByRole('button', { name: 'Undo the fill' }).element();
    expect(topOf(save().element())).toBeCloseTo(topOf(undo), 0);
    expect(topOf(undo)).toBeGreaterThan(card().element().getBoundingClientRect().bottom);

    while (skip().query() !== null) {
      await skip().click();
      await settled();
    }
    await expect.element(save()).toBeVisible();
    expect(save().element().closest('header')).not.toBeNull();
  });

  it('says how many are the person’s where fillfree has none, with the save still in reach', async () => {
    await beside([field('e5', 'What draws you to working on the water?', { kind: 'longText' })]);
    await expect.element(card()).toBeVisible();
    await expect.element(page.getByText('1 for you')).toBeVisible();
    await expect.element(save()).toBeVisible();
    expect(topOf(save().element())).toBeGreaterThan(
      card().element().getBoundingClientRect().bottom,
    );
  });

  it('wraps a long name beside its count at the narrowest, neither cut', async () => {
    const made = await beside(FORM(), 320);
    await made.app.fill();
    await settled();
    await expect.element(card()).toBeVisible();
    const header = heading().element().closest('header');
    expect(header?.scrollWidth).toBe(header?.clientWidth);
    const far = page.getByText('3 of 5 filled').element();
    expect(far.getClientRects()).toHaveLength(1);
  });
});
