import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { ResumeSummary } from '../../resume/summary';
import type { Found } from './found';
import { ResumeStep, type ResumeState } from './ResumeStep';
import styles from './resume-step.module.css';

/* The resume step's card once a file is read: what the read found, in boxes like a form's. */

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

function show(state: ResumeState, theme: 'light' | 'dark' = 'light') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('main');
  host.style.width = '1040px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(ResumeStep, {
        state,
        onFile: () => undefined,
        onContinue: () => undefined,
        onSkip: () => undefined,
      }),
    );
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

/** The brand's field, drawn while a file is read. */
const fieldOf = (zone: Element) =>
  zone.querySelector<HTMLElement>(`.${styles['field'] ?? 'field'}`);

describe('the resume step once a file is read', () => {
  it('shows what it found, name, role and two skills, each under its label', async () => {
    const zone = show(read(FOUND));
    await expect.element(zone).toBeVisible();
    expect(rows(zone.element())).toEqual([
      ['Name', 'Ama Mensah'],
      ['Role', 'Second Mate, Harbour Ferries'],
      ['Skills', 'Pilotage, Radar and 2 more'],
    ]);
    // The brand's field gave way to them.
    expect(fieldOf(zone.element())).toBeNull();
  });

  it('shows only what the resume gave, and the brand’s field, full, where that’s nothing', async () => {
    const zone = show(read({ role: 'Deck Officer', skills: [], more: 0 }));
    await expect.element(zone).toBeVisible();
    expect(rows(zone.element())).toEqual([['Role', 'Deck Officer']]);
    expect(fieldOf(zone.element())).toBeNull();

    // Nothing found, or the profile it went into not read: the field, as while it was read.
    for (const found of [{ skills: [], more: 0 }, undefined]) {
      root?.unmount();
      document.body.replaceChildren();
      const bare = show(read(found));
      await expect.element(bare).toBeVisible();
      expect(rows(bare.element())).toEqual([]);
      expect(fieldOf(bare.element())).not.toBeNull();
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

  it('draws the reading field, and what was found, on the page’s ground in dark, not the brand’s white', async () => {
    const zone = show({ status: 'reading', file: { name: SUMMARY.fileName, size: 1 } }, 'dark');
    await expect.element(zone).toBeVisible();
    const probe = document.createElement('span');
    probe.style.background = 'var(--canvas)';
    document.body.append(probe);
    const ground = getComputedStyle(probe).backgroundColor;
    expect(ground).not.toBe('rgb(255, 255, 255)');
    const field = fieldOf(zone.element());
    expect(field).not.toBeNull();
    expect(getComputedStyle(field ?? document.body).backgroundColor).toBe(ground);

    root?.unmount();
    document.body.replaceChildren(probe);
    const found = show(read(FOUND), 'dark');
    await expect.element(found).toBeVisible();
    for (const box of found.element().querySelectorAll('dd')) {
      expect(getComputedStyle(box).backgroundColor).toBe(ground);
    }
  });
});
