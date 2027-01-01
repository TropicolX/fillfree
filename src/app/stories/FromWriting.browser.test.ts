import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { StoryFields } from '../../bank/entry';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';
import { FromWriting } from './FromWriting';

/* "From a letter or review", over a made-up deck officer's cover letter. */

let root: Root | undefined;

afterEach(() => {
  backOnline();
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FLOOD =
  'When the storm flooded the lower deck, I moved forty passengers to the upper saloon in ten minutes, and nobody was hurt.';
const RADAR =
  'Two of the crew had never used radar, so I ran drills with them every night, and both passed the check within a month.';
const LETTER = `Dear crewing team,\n\n${FLOOD}\n\nI would love to join your crew.\n\n${RADAR}\n\nWarm wishes`;

/**
 * The flow, with `found` as the stories found in what's pasted (or how finding goes): what it was
 * asked to look in (`looked`), the stories kept (`kept`), what was told to be heard (`told`) and
 * what it said it kept when done (`done`).
 */
function show({
  found = [FLOOD, RADAR],
}: { found?: readonly string[] | (() => Promise<readonly string[]>) } = {}) {
  const looked: string[] = [];
  const kept: StoryFields[] = [];
  const told: string[] = [];
  const done: number[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(FromWriting, {
        find: (text) => {
          looked.push(text);
          return typeof found === 'function' ? found() : Promise.resolve(found);
        },
        hear: (words) => {
          told.push(words);
          return Promise.resolve(['moved forty passengers', 'in ten minutes']);
        },
        keep: (story) => {
          kept.push(story);
          return Promise.resolve();
        },
        onDone: (count) => {
          done.push(count);
        },
      }),
    );
  });
  return { looked, kept, told, done };
}

const pasted = () => page.getByRole('textbox', { name: 'Paste it here' });
const look = () => page.getByRole('button', { name: 'Find the stories' });
const story = () => page.getByRole('textbox', { name: 'The story' });
const asked = () => page.getByRole('heading', { name: 'Is this one of your stories?' });

describe('"From a letter or review"', () => {
  it('says it couldn’t be read where the look failed, and looks again at the next press', async () => {
    let looks = 0;
    show({
      found: () => {
        looks += 1;
        return looks === 1 ? Promise.reject(new Error('Broken.')) : Promise.resolve([FLOOD]);
      },
    });
    await pasted().fill(FLOOD);
    await look().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read that. Try again.');
    await expect.element(pasted()).toHaveValue(FLOOD);
    await look().click();
    await expect.element(asked()).toBeVisible();
  });

  it('asks for something first, and says when it finds no story, with what was pasted still there', async () => {
    const { looked } = show({ found: [] });
    await expect.element(pasted()).toHaveFocus();

    await look().click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('Paste it first.');
    expect(looked).toEqual([]);

    await pasted().fill('  I would love to join your crew.  ');
    await look().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree found no stories in that. A story says what happened and how it turned out.',
      );
    expect(looked).toEqual(['I would love to join your crew.']);
    await expect.element(pasted()).toHaveValue('  I would love to join your crew.  ');
  });

  it('gives each story found in the box to change, and keeps only the chips kept, as brought in', async () => {
    const { looked, kept, told, done } = show();
    await pasted().fill(LETTER);
    await look().click();
    expect(looked).toEqual([LETTER]);

    await expect
      .element(page.getByRole('region', { name: 'From a letter or review Story 1 of 2' }))
      .toBeVisible();
    await expect.element(asked()).toHaveFocus();
    await expect.element(story()).toHaveValue(FLOOD);
    // If it's cleared, the grey story in its place says it's one, so it isn't read as found.
    await expect
      .element(story())
      .toHaveAttribute('placeholder', expect.stringMatching(/^For example, \S/u));
    const changed = FLOOD.replace('forty', 'about forty');
    await story().fill(changed);
    await page.getByRole('button', { name: 'Next' }).click();
    expect(told).toEqual([changed]);
    await page.getByRole('button', { name: 'Remove in ten minutes' }).click();
    await page.getByRole('button', { name: 'These are right' }).click();

    // The next story is as it was found, not as the last was changed.
    await expect
      .element(page.getByRole('region', { name: 'From a letter or review Story 2 of 2' }))
      .toBeVisible();
    await expect.element(story()).toHaveValue(RADAR);
    expect(kept).toEqual([
      {
        label: 'moved forty passengers',
        words: changed,
        where: null,
        taps: [],
        facts: [{ id: 'heard-1', text: 'moved forty passengers', confirmed: true }],
        questionKinds: ['a-time-when'],
        source: 'imported',
      },
    ]);

    await page.getByRole('button', { name: 'Skip this one' }).click();
    expect(done).toEqual([1]);
  });

  it('looks once, saying so, with the box held and nothing else to press meanwhile', async () => {
    let finish: (found: readonly string[]) => void = () => undefined;
    const { looked } = show({
      found: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    await pasted().fill(LETTER);
    await look().click();
    await expect.element(page.getByText('Looking for stories')).toBeVisible();
    await expect.element(pasted()).toHaveAttribute('readonly');
    await expect.element(page.getByRole('button', { name: 'Done for now' })).toBeDisabled();
    // Pending, it keeps the keyboard, and pressing it again does nothing.
    const looking = page.getByRole('button', { name: 'Looking for stories' });
    await expect.element(looking).toHaveAttribute('aria-disabled', 'true');
    await expect.element(looking).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(looked).toHaveLength(1);

    finish([RADAR]);
    await expect.element(story()).toHaveValue(RADAR);
    // One story found: no "Story 1 of 1", as there's nothing to count.
    await expect
      .element(page.getByRole('region', { name: 'From a letter or review', exact: true }))
      .toBeVisible();
  });

  it('ends with nothing kept on "Done for now" before anything is found', async () => {
    const { done } = show();
    await page.getByRole('button', { name: 'Done for now' }).click();
    expect(done).toEqual([0]);
  });

  it('says while there’s no connection that their AI answers once there is', async () => {
    show();
    goOnline(false);
    await expect
      .element(look())
      .toHaveAccessibleDescription('Your AI answers once you’re back online.');
  });
});
