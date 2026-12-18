import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { ResumeSummary } from '../../resume/summary';
import type { Found } from './found';
import { withMotion } from '../../ui/browser-test-motion';
import { ResumeStep, type ResumeState } from './ResumeStep';
import styles from './resume-step.module.css';

/* The resume step's box: the start of the person's profile, in boxes like a form's, a bar in each
   until a read finds their words. */

let root: Root | undefined;

// Wide enough for what was found beside the file: under 600px the words carry the card.
beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(async () => {
  await page.viewport(414, 896);
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

const SUMMARY: ResumeSummary = {
  fileName: 'ama-mensah.pdf',
  size: 30_000,
  readAt: 1,
  profileId: 'p1',
  counts: { roles: 2, degrees: 1, skills: 4 },
  unsure: [],
};

const FOUND: Found = {
  name: 'Ama Mensah',
  role: 'Second Mate, Harbour Ferries',
  skills: ['Pilotage', 'Radar'],
  more: 2,
};

const stepIn = (state: ResumeState) =>
  createElement(ResumeStep, {
    state,
    onFile: () => undefined,
    onContinue: () => undefined,
    onSkip: () => undefined,
  });

function show(state: ResumeState, theme: 'light' | 'dark' = 'light', width = 1040) {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('main');
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(stepIn(state));
  });
  return page.getByRole('region', { name: 'Your resume file' });
}

const read = (found?: Found): ResumeState => ({
  status: 'read',
  file: { name: SUMMARY.fileName, size: SUMMARY.size },
  summary: SUMMARY,
  ...(found !== undefined && { found }),
});

/** Each label the card shows, with its box's words. */
const rows = (zone: Element) =>
  [...zone.querySelectorAll('dl > div')].map((row) => [
    row.querySelector('dt')?.textContent,
    row.querySelector('dd')?.textContent,
  ]);

/** The first words drawn in `box`. */
const textIn = (box: Element) => document.createTreeWalker(box, NodeFilter.SHOW_TEXT).nextNode();

/** The bars where the words will go, each with its highlighter. */
const barsOf = (zone: Element) => [
  ...zone.querySelectorAll<HTMLElement>(`.${styles['bar'] ?? 'bar'}`),
];

/** Every transition and animation in `zone` run to its end. */
const settle = async (zone: Element) => {
  await Promise.all(zone.getAnimations({ subtree: true }).map(({ finished }) => finished));
};

describe('the resume step before a file and while it’s read', () => {
  it('is the profile’s first fields, a bar in each, a picture a screen reader passes over', async () => {
    const zone = show({ status: 'empty' });
    await expect.element(zone).toBeVisible();
    expect(rows(zone.element())).toEqual([
      ['Name', ''],
      ['Role', ''],
      ['Skills', ''],
    ]);
    expect(zone.element().querySelector('dl')?.getAttribute('aria-hidden')).toBe('true');
    const bars = barsOf(zone.element());
    expect(bars).toHaveLength(3);
    // Grey, the highlighter not yet over them, each as long as its box's words might run.
    for (const bar of bars) expect(bar.firstElementChild?.getBoundingClientRect().width).toBe(0);
    const widths = bars.map((bar) => bar.getBoundingClientRect().width);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    // A panel like any other: no dashed edge, the old upload box's.
    expect(getComputedStyle(zone.element()).borderTopStyle).toBe('solid');
  });

  it('runs the highlighter over each bar in turn as the file is read', async () => {
    const zone = show({ status: 'reading', file: { name: SUMMARY.fileName, size: 1 } });
    await expect.element(zone).toBeVisible();
    const inks = barsOf(zone.element()).map((bar) => bar.firstElementChild as HTMLElement);
    expect(inks.map((ink) => getComputedStyle(ink).transitionDelay)).toEqual([
      '0.2s',
      '0.3s',
      '0.4s',
    ]);
    await settle(zone.element());
    for (const ink of inks) {
      expect(ink.getBoundingClientRect().width).toBe(
        ink.parentElement?.getBoundingClientRect().width,
      );
    }
  });
});

describe('the resume step once a file is read', () => {
  it('shows what it found, name, role and two skills, each under its label', async () => {
    const zone = show(read(FOUND));
    await expect.element(zone).toBeVisible();
    expect(rows(zone.element())).toEqual([
      ['Name', 'Ama Mensah'],
      ['Role', 'Second Mate, Harbour Ferries'],
      ['Skills', 'Pilotage, Radar and 2 more'],
    ]);
    // The bars gave way to them, and a screen reader hears them.
    expect(barsOf(zone.element())).toEqual([]);
    expect(zone.element().querySelector('dl')?.hasAttribute('aria-hidden')).toBe(false);
  });

  it('read on this visit, lands its words on the highlighter, which wipes off them a box at a time', async () => {
    await withMotion();
    // In dark, where the words' own colour isn't the highlighter's ink.
    const zone = show(
      { status: 'reading', file: { name: SUMMARY.fileName, size: SUMMARY.size } },
      'dark',
    );
    await expect.element(zone).toBeVisible();
    flushSync(() => {
      root?.render(stepIn(read({ ...FOUND, role: undefined })));
    });
    const values = [...zone.element().querySelectorAll<HTMLElement>('dd > span')];
    expect(values.map((value) => value.textContent)).toEqual([
      'Ama Mensah',
      'Not found',
      'Pilotage, Radar and 2 more',
    ]);
    // The words are there at once, with no empty box between the bars and them.
    for (const value of values) expect(getComputedStyle(value).opacity).toBe('1');
    const [name, none, skills] = values;
    if (name === undefined || none === undefined || skills === undefined)
      throw new Error('3 boxes');
    const marked = [name, skills];
    const wiped = (value: Element) => getComputedStyle(value).getPropertyValue('--resume-wiped');
    const ink = 'rgb(14, 15, 26)';
    const own = getComputedStyle(none).color;
    // Each found box's words on the highlighter, the letters in its ink, wiping off them in turn:
    // one edge for the yellow and the ink, so each letter takes its own colour as the yellow goes.
    for (const value of marked) {
      expect(wiped(value)).toBe('0%');
      expect(getComputedStyle(value).backgroundClip).toBe('text, padding-box');
      expect(getComputedStyle(value).backgroundImage).toContain(`${own} 0%, ${ink} 0%`);
    }
    expect(marked.map((value) => getComputedStyle(value).animationDelay)).toEqual([
      '0.52s',
      '0.72s',
    ]);
    // A box the resume gave nothing for has nothing read to mark.
    expect(getComputedStyle(none).backgroundImage).toBe('none');
    await settle(zone.element());
    for (const value of marked) {
      expect(wiped(value)).toBe('100%');
      expect(getComputedStyle(value).backgroundImage).toContain(`${own} 100%, ${ink} 100%`);
    }

    // On a later visit, read before it, the words fade in with no highlighter.
    root?.unmount();
    document.body.replaceChildren();
    const later = show(read(FOUND), 'dark');
    await expect.element(later).toBeVisible();
    for (const value of later.element().querySelectorAll('dd > span')) {
      expect(getComputedStyle(value).backgroundImage).toBe('none');
    }
  });

  it('says which box the resume gave nothing for, and fills every bar where that’s all of them', async () => {
    const zone = show(read({ role: 'Deck Officer', skills: [], more: 0 }));
    await expect.element(zone).toBeVisible();
    expect(rows(zone.element())).toEqual([
      ['Name', 'Not found'],
      ['Role', 'Deck Officer'],
      ['Skills', 'Not found'],
    ]);
    expect(barsOf(zone.element())).toEqual([]);

    // Nothing found, or the profile it went into not read: the bars, full to their boxes' ends.
    for (const found of [{ skills: [], more: 0 }, undefined]) {
      root?.unmount();
      document.body.replaceChildren();
      const bare = show(read(found));
      await expect.element(bare).toBeVisible();
      await settle(bare.element());
      const bars = barsOf(bare.element());
      expect(bars).toHaveLength(3);
      for (const bar of bars) {
        const box = bar.parentElement;
        const room =
          (box?.clientWidth ?? 0) - 2 * parseFloat(getComputedStyle(box ?? bar).paddingLeft);
        expect(bar.getBoundingClientRect().width).toBe(room);
        expect(bar.firstElementChild?.getBoundingClientRect().width).toBe(room);
      }
    }
  });

  it('keeps every box one line, a long role cut at its end and “and 2 more” always in sight', async () => {
    const zone = show(
      read({
        ...FOUND,
        role: 'Senior Second Mate and Safety Officer, Harbour Ferries and Island Lines',
        skills: ['Electronic chart display and information systems', 'Radar'],
      }),
    );
    await expect.element(zone).toBeVisible();
    const boxes = [...zone.element().querySelectorAll('dd')];
    expect(boxes).toHaveLength(3);
    for (const box of boxes) {
      expect(box.getBoundingClientRect().height).toBe(40);
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    }
    const more = page.getByText('and 2 more').element().getBoundingClientRect();
    const last = boxes.at(-1)?.getBoundingClientRect();
    expect(more.right).toBeLessThanOrEqual((last?.right ?? 0) - 12);
    // An ellipsis is drawn only by a block box that clips its own words, so the role's and the
    // skills' words each sit in one, and are cut there.
    for (const box of boxes.slice(1)) {
      const cut = textIn(box)?.parentElement;
      expect(cut?.scrollWidth).toBeGreaterThan(cut?.clientWidth ?? 0);
      const { display, overflowX, textOverflow } = getComputedStyle(cut ?? box);
      expect({ display, overflowX, textOverflow }).toEqual({
        display: 'block',
        overflowX: 'hidden',
        textOverflow: 'ellipsis',
      });
    }
  });

  it('breaks what it says between its sentences, not inside one, where a line can’t hold both', async () => {
    const zone = show(read(FOUND), 'light', 900);
    await expect.element(zone).toBeVisible();
    // The line under the file, which starts with "Read." in bold.
    const said = zone.element().querySelector('strong')?.closest('p') ?? zone.element();
    /** The top of the line `word` is drawn on. */
    const lineOf = (word: string) => {
      const walker = document.createTreeWalker(said, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
        const at = text.textContent?.indexOf(word) ?? -1;
        if (at === -1) continue;
        const range = document.createRange();
        range.setStart(text, at);
        range.setEnd(text, at + word.length);
        return Math.round(range.getBoundingClientRect().top);
      }
      throw new Error(`“${word}” isn’t said.`);
    };
    expect(lineOf('skills.')).toBe(lineOf('Read.'));
    expect(lineOf('3.')).toBe(lineOf('You’ll'));
    expect(lineOf('You’ll')).toBeGreaterThan(lineOf('Read.'));
  });

  it('draws the boxes, being read and read, on the page’s ground in dark, not the brand’s white', async () => {
    const zone = show({ status: 'reading', file: { name: SUMMARY.fileName, size: 1 } }, 'dark');
    await expect.element(zone).toBeVisible();
    const probe = document.createElement('span');
    probe.style.background = 'var(--canvas)';
    document.body.append(probe);
    const ground = getComputedStyle(probe).backgroundColor;
    expect(ground).not.toBe('rgb(255, 255, 255)');
    const boxes = zone.element().querySelectorAll('dd');
    expect(boxes).toHaveLength(3);
    for (const box of boxes) expect(getComputedStyle(box).backgroundColor).toBe(ground);

    root?.unmount();
    document.body.replaceChildren(probe);
    const found = show(read(FOUND), 'dark');
    await expect.element(found).toBeVisible();
    for (const box of found.element().querySelectorAll('dd')) {
      expect(getComputedStyle(box).backgroundColor).toBe(ground);
    }
  });
});
