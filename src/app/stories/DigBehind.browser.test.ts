import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { StoryFields } from '../../bank/entry';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { ResumeLine } from './behind';
import { DigBehind } from './DigBehind';
import { expectReportIt } from '../../errors/report-it.fixture';

/* "From your resume"'s steps, over two lines of a made-up deck officer's resume. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const RADAR = 'Trained three new deckhands on the radar';
const WAIT = 'Cut the boarding wait by half';
const FERRIES = { kind: 'job', name: 'Harbour Ferries' } as const;

const LINES: readonly ResumeLine[] = [
  { text: RADAR, where: FERRIES, under: 'Deck officer, Harbour Ferries' },
  { text: WAIT, where: FERRIES, under: 'Deck officer, Harbour Ferries' },
];

const TOLD = 'Two of them had never used radar, so I ran it with them every night for a month.';

/**
 * The flow over `LINES`: what's heard in each story (or how hearing goes, each time), the stories
 * kept (in `kept`) and what it said it kept when done (in `done`). `keep` stands in for the bank;
 * by default it keeps at once.
 */
function show({
  heard = ['two had never used radar', 'every night', 'for a month'],
  keep,
}: {
  heard?: readonly string[] | (() => Promise<readonly string[]>);
  keep?: (story: StoryFields) => Promise<unknown>;
} = {}) {
  const kept: StoryFields[] = [];
  const told: string[] = [];
  const done: number[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(DigBehind, {
        lines: LINES,
        hear: (words) => {
          told.push(words);
          return typeof heard === 'function' ? heard() : Promise.resolve(heard);
        },
        keep:
          keep ??
          ((story) => {
            kept.push(story);
            return Promise.resolve();
          }),
        onDone: (count) => {
          done.push(count);
        },
      }),
    );
  });
  return { kept, told, done };
}

const line = (text: string) => page.getByRole('heading', { name: `“${text}”` });
const box = () => page.getByRole('textbox', { name: 'What’s the story behind this?' });

/** Tells the line asked the story `TOLD`. */
async function tell() {
  await box().fill(TOLD);
  await page.getByRole('button', { name: 'Next' }).click();
}

describe('"From your resume", a line at a time', () => {
  it('asks a line at a time, and keeps a story of only the chips they kept', async () => {
    const { kept, told, done } = show();
    await expect.element(line(RADAR)).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'From your resume Line 1 of 2' }))
      .toBeVisible();
    await expect.element(page.getByText('Deck officer, Harbour Ferries')).toBeVisible();
    // The grey story in the box says it's one, so it isn't read as told already.
    await expect
      .element(box())
      .toHaveAttribute('placeholder', expect.stringMatching(/^For example, \S/u));
    await tell();
    await page.getByRole('button', { name: 'Remove for a month' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    await expect.element(line(WAIT)).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: 'From your resume Line 2 of 2' }))
      .toBeVisible();
    await expect.element(page.getByRole('status').filter({ hasText: 'Kept.' })).toBeVisible();
    // The next line starts empty.
    await expect.element(box()).toHaveValue('');
    expect(told).toEqual([TOLD]);
    expect(kept).toEqual([
      {
        label: RADAR,
        words: TOLD,
        where: FERRIES,
        taps: [],
        facts: [
          { id: 'heard-1', text: 'two had never used radar', confirmed: true },
          { id: 'heard-2', text: 'every night', confirmed: true },
        ],
        questionKinds: ['a-time-when'],
      },
    ]);
    expect(done).toEqual([]);
  });

  it('keeps nothing of a line skipped or left, and counts what it kept when done', async () => {
    const left = show();
    await tell();
    await page.getByRole('button', { name: 'These are right' }).click();
    await expect.element(line(WAIT)).toHaveFocus();
    await box().fill('We cut it.');
    await page.getByRole('button', { name: 'Done for now' }).click();
    expect(left.done).toEqual([1]);
    expect(left.kept.map(({ label }) => label)).toEqual([RADAR]);
    root?.unmount();
    document.body.replaceChildren();

    const skipped = show();
    await page.getByRole('button', { name: 'Skip this one' }).click();
    await expect.element(line(WAIT)).toHaveFocus();
    // Nothing kept, so nothing said.
    await expect.element(page.getByText('Kept.', { exact: true })).not.toBeInTheDocument();
    await page.getByRole('button', { name: 'Skip this one' }).click();
    expect(skipped.done).toEqual([0]);
    expect(skipped.kept).toEqual([]);
  });

  it('asks again, keeping nothing, where nothing was told, heard, or kept on the check', async () => {
    const quiet = show({ heard: [] });
    await page.getByRole('button', { name: 'Next' }).click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Tell it first, or skip this one.');
    await tell();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'I couldn’t find anything to keep in that. Say what you did and how it ended.',
      );
    // Their words are still there to add to.
    await expect.element(box()).toHaveValue(TOLD);
    expect(quiet.kept).toEqual([]);
    root?.unmount();
    document.body.replaceChildren();

    const picky = show({ heard: ['every night'] });
    await tell();
    await page.getByRole('button', { name: 'Remove every night' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Nothing kept from that. Change it, or skip this one.');
    await expect.element(line(RADAR)).toBeVisible();
    expect(picky.kept).toEqual([]);
  });

  it('says nothing was heard where hearing failed, after a line where something was', async () => {
    let hearings = 0;
    const { kept } = show({
      heard: () => {
        hearings += 1;
        return hearings === 1
          ? Promise.resolve(['two had never used radar'])
          : Promise.reject(new Error('The AI is offline.'));
      },
    });
    await tell();
    await page.getByRole('button', { name: 'These are right' }).click();
    await expect.element(line(WAIT)).toHaveFocus();
    await tell();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'I couldn’t find anything to keep in that. Say what you did and how it ended.',
      );
    expect(kept.map(({ label }) => label)).toEqual([RADAR]);
  });

  it('waits while a story is kept, says a keep that failed, and keeps it when tried again', async () => {
    const kept: StoryFields[] = [];
    let fail: (() => void) | undefined;
    let tries = 0;
    show({
      keep: (story) => {
        tries += 1;
        if (tries === 1) {
          return new Promise((_, reject) => {
            fail = () => {
              reject(new Error('The disk is full.'));
            };
          });
        }
        kept.push(story);
        return Promise.resolve();
      },
    });
    await tell();
    await page.getByRole('button', { name: 'These are right' }).click();
    await expect.element(page.getByText('Keeping it…')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Skip this one' })).toBeDisabled();
    await expect.element(page.getByRole('button', { name: 'Done for now' })).toBeDisabled();

    fail?.();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep it. Try again.');
    await expectReportIt('E106', 'stories');
    await expect.element(page.getByRole('button', { name: 'Skip this one' })).toBeEnabled();
    expect(kept).toEqual([]);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(line(WAIT)).toHaveFocus();
    expect(kept.map(({ label }) => label)).toEqual([RADAR]);
  });
});
