import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { BankEntry } from '../../bank/entry';
import { questionOn } from '../../questions/practice';
import type { StoryTheme } from '../../questions/themes';
import '../../ui/fonts.css';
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

/** How wide each figure in the head's line is set, by the figure. */
function figureWidths() {
  const line = head().element().querySelector('p');
  if (line === null) throw new Error('No line.');
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const widths = new Map<string, number>();
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const figure = node.nodeValue ?? '';
    if (!/^\d$/u.test(figure)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    widths.set(figure, range.getBoundingClientRect().width);
  }
  return widths;
}

describe('the Stories head', () => {
  it('sets its count in tabular figures, so the space after a narrow 1 stays open', async () => {
    show([story('s1', ['lead'])], true);
    await expect.element(head()).toMatchTextContent(/1 of 7 covered\./u);
    await document.fonts.ready;

    const widths = figureWidths();
    expect([...widths.keys()]).toEqual(['1', '7']);
    expect(widths.get('1')).toBeCloseTo(widths.get('7') ?? 0, 1);
  });

  it('on a first visit, says to tell it once, and starts from the resume where it has lines', async () => {
    const { started } = show([], true);
    await expect.element(head()).toBeVisible();

    expect(words()).toEqual([
      'tell it once.',
      'From your stories, fillfree answers “tell us about a time” questions in your words. Start from a line of your resume: what’s the story behind it?',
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
      'tell it once.',
      'From your stories, fillfree answers “tell us about a time” questions in your words. Say or type what happened, a question at a time.',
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
      'Bring one in',
      '',
    ]);
    await expect.element(head().getByText('3 of 7')).toBeVisible();
    await head().getByRole('button', { name: 'Tell one about a mistake' }).click();
    expect(started).toEqual([[{ theme: 'mistake', question: questionOn('mistake') }, 'p-main']]);
  });

  it('once there are stories, puts the other ways in a menu under one link', async () => {
    const { started } = show([story('s1', ['lead'])], true);
    const bring = head().getByRole('button', { name: 'Bring one in' });
    await expect.element(bring).toHaveAttribute('aria-haspopup', 'true');
    // A link on the ground, as the others were, after "or".
    expect(getComputedStyle(bring.element()).textDecorationLine).toBe('underline');
    expect(head().element().querySelector('[class*="others"]')?.textContent).toBe('orBring one in');

    await bring.click();
    const menu = page.getByRole('menu', { name: 'Bring one in' });
    await expect.element(menu).toBeVisible();
    expect(
      [...menu.element().querySelectorAll('[role="menuitem"]')].map((each) => each.textContent),
    ).toEqual(['From your resume', 'Interview practice', 'From a letter or review']);
    // It hangs under the link, from its start.
    const under = bring.element().getBoundingClientRect();
    const hangs = menu.element().getBoundingClientRect();
    expect(hangs.top).toBeGreaterThanOrEqual(under.bottom);
    expect(Math.abs(hangs.left - under.left)).toBeLessThan(2);

    await menu.getByRole('menuitem', { name: 'From a letter or review' }).click();
    expect(started).toEqual([['writing', 'p-bring']]);
  });

  it('opens its menu from the keyboard, and closes it with Escape, back on its link', async () => {
    const { started } = show([story('s1', ['lead'])], false);
    const bring = head().getByRole('button', { name: 'Bring one in' });
    bring.element().focus();
    await userEvent.keyboard('{Enter}');
    const menu = page.getByRole('menu', { name: 'Bring one in' });
    // No resume lines left to tell, so not that one.
    await expect.element(menu.getByRole('menuitem', { name: 'Interview practice' })).toHaveFocus();
    expect(menu.getByRole('menuitem', { name: 'From your resume' }).query()).toBeNull();
    await userEvent.keyboard('{Escape}');
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(bring).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{Enter}');
    expect(started).toEqual([['writing', 'p-bring']]);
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
      // The one way besides the pill: a link, as a menu of one would only hide it.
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
