import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import type { StoryTheme } from '../../questions/themes';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { StoriesHead, type Start } from './StoriesHead';

/* The Stories page's head over a made-up deck officer's stories, in each of its states. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const story = (id: string, kinds: StoryTheme[], hidden = false) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    label: `Crossing ${id}`,
    questionKinds: ['a-time-when', ...kinds],
    private: hidden,
  });

/** The head over `kept` and a resume with lines to tell or not; what it starts is in `started`. */
function show(kept: readonly BankEntry[] | undefined, resume: boolean | undefined) {
  const started: [Start, string][] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(StoriesHead, {
        kept,
        resume,
        said: '',
        base: 'p',
        onStart: (start, from) => started.push([start, from]),
      }),
    );
  });
  return { started };
}

const head = () => page.getByRole('banner');
/** The head's line, its sentence, then its actions' words, in order. */
const words = () =>
  [...head().element().querySelectorAll('p, button')].map((each) => each.textContent);

describe('the Stories head', () => {
  it('on a first visit, says to tell it once, and starts from the resume where it has lines', async () => {
    const { started } = show([], true);
    await expect.element(head()).toBeVisible();

    expect(words()).toEqual([
      'Tell it once.',
      'fillfree answers “tell us about a time” questions from your stories, in your words. Start from a line of your resume: what’s the story behind it?',
      'Start from your resume',
      'Interview practice',
      'From a letter or review',
      '',
    ]);
    await expect.element(head().getByText('once.')).toBeVisible();
    await head().getByRole('button', { name: 'Start from your resume' }).click();
    expect(started).toEqual([['resume', 'p-main']]);
  });

  it('on a first visit with no resume to ask about, starts with practice', async () => {
    show([], false);
    await expect.element(head()).toBeVisible();

    expect(words()).toEqual([
      'Tell it once.',
      'fillfree answers “tell us about a time” questions from your stories, in your words. Say or type what happened, a question at a time.',
      'Start interview practice',
      'From a letter or review',
      '',
    ]);
  });

  it('counts the common questions with a story fillfree may use, and asks for the next', async () => {
    // A mistake is told only in a private story, so it isn't covered.
    const { started } = show(
      [
        story('s1', ['disagreement', 'lead']),
        story('s2', ['learning']),
        story('s3', ['mistake'], true),
      ],
      true,
    );
    await expect.element(head()).toBeVisible();

    expect(words()).toEqual([
      '3 of 7 covered.',
      'Next to tell: a mistake. Something you shipped that broke, or a call you’d make differently now.',
      'Tell one about a mistake',
      'From your resume',
      'Interview practice',
      'From a letter or review',
      '',
    ]);
    await expect.element(head().getByText('3 of 7')).toBeVisible();
    await head().getByRole('button', { name: 'Tell one about a mistake' }).click();
    await head().getByRole('button', { name: 'From a letter or review' }).click();
    expect(started).toEqual([
      [{ theme: 'mistake', question: questionOn('mistake') }, 'p-main'],
      ['writing', 'p-writing'],
    ]);
  });

  it('with every one covered, offers practice, and no resume where every line is told', async () => {
    show(
      [
        story('s1', ['disagreement', 'mistake', 'lead']),
        story('s2', ['learning', 'deadline']),
        story('s3', ['proud', 'helping']),
      ],
      false,
    );
    await expect.element(head()).toBeVisible();

    expect(words()).toEqual([
      '7 of 7 covered.',
      'Each common question has a story to answer from. More give fillfree more to choose from.',
      'Start interview practice',
      'From a letter or review',
      '',
    ]);
  });

  it('holds the line’s place, with no action, while the stories or the resume are read', async () => {
    show(undefined, true);
    await expect.element(head().getByRole('heading', { name: 'Stories' })).toBeVisible();
    expect(words()).toEqual([]);
    root?.unmount();
    document.body.replaceChildren();

    show([], undefined);
    await expect.element(head().getByRole('heading', { name: 'Stories' })).toBeVisible();
    expect(words()).toEqual([]);
  });
});
