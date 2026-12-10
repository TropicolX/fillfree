import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { BankEntry } from '../../bank/entry';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Live } from '../live';
import type { StoryChanges } from './changes';
import { clashesOf, clashKey, type Answers } from './merged';
import { StoriesPage } from './StoriesPage';
import { expectReportIt } from '../../errors/report-it.fixture';

/* Merging one of a made-up deck officer's stories into another, on the Stories page. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  history.replaceState(null, '', location.pathname + location.search);
});

const story = (id: string, over: Partial<BankEntry>) =>
  BankEntry.parse({ id, createdAt: 1, updatedAt: 1, profileId: null, shelf: 'stories', ...over });

const FOG = story('s5', {
  label: 'Brought the ferry in on one engine',
  words: 'Two engines went down off the point.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  facts: [
    { id: 'f1', text: 'two engines down', confirmed: true },
    { id: 'f2', text: 'brought 40 people in on one engine', confirmed: true },
  ],
});
const AGAIN = story('s6', {
  label: 'The night the engines went',
  words: 'We limped in on the spare.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  facts: [
    { id: 'f1', text: 'brought about 38 people in on one engine', confirmed: true },
    { id: 'f2', text: 'a pilot boat met us at the breakwater', confirmed: true },
  ],
  private: true,
});
const LOG = story('s7', {
  label: 'Kept the crossing log for a year',
  facts: Array.from({ length: 39 }, (_, at) => ({
    id: `l${String(at)}`,
    text: `crossing ${'abcdefghijklmnopqrstuvwxyz'.charAt(at % 26)}${'xy'.charAt(Math.floor(at / 26))} logged`,
    confirmed: true,
  })),
});

/** Changes that save, each merge and restore kept to look at. */
function saving(over: Partial<StoryChanges> = {}) {
  const merges: [string, string, Answers][] = [];
  const restores: BankEntry[][] = [];
  const changes: StoryChanges = {
    themes: () => Promise.resolve(),
    private: () => Promise.resolve(),
    people: () => Promise.resolve(),
    exactFigures: () => Promise.resolve(),
    edit: () => Promise.resolve(),
    delete: () => Promise.resolve(),
    merge: (keptId, otherId, answers) => {
      merges.push([keptId, otherId, answers]);
      return Promise.resolve([FOG, AGAIN]);
    },
    restore: (...stories) => {
      restores.push(stories);
      return Promise.resolve();
    },
    ...over,
  };
  return { changes, merges, restores };
}

/** The Stories page at FOG's address over `kept`, which `set` changes as the bank would. */
function show(kept: readonly BankEntry[], changes: StoryChanges) {
  location.hash = '#/stories/s5';
  let value = kept;
  const listeners = new Set<() => void>();
  const stories: Live<readonly BankEntry[] | undefined> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => value,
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
          hear: () => Promise.resolve([]),
          keep: () => Promise.resolve(),
        },
        applications: {
          record: () => Promise.resolve(undefined),
          job: () => Promise.resolve(undefined),
        },
        changes,
      }),
    );
  });
  return (next: readonly BankEntry[]) => {
    value = next;
    flushSync(() => {
      for (const each of listeners) each();
    });
  };
}

const start = () => page.getByRole('button', { name: 'Merge another story' });
/** Picks a story, or a fact, in the merge by its words. */
const pick = (name: string) =>
  page
    .getByRole('group', { name: 'Merge another story into this one' })
    .getByText(name, { exact: true })
    .click();
const mergeButton = () => page.getByRole('button', { name: 'Merge stories' });
const toasts = () => page.getByRole('region', { name: 'notifications' });
const [CLASH] = clashesOf(FOG, AGAIN);
if (CLASH === undefined) throw new Error('The two stories should disagree.');

describe('merging another story into one', () => {
  it('is offered only where there’s another story, and Cancel or Escape leaves focus on it', async () => {
    const set = show([FOG], saving().changes);
    await expect.element(page.getByRole('heading', { name: 'Used in' })).toBeVisible();
    await expect
      .element(page.getByRole('heading', { name: 'Told it twice?' }))
      .not.toBeInTheDocument();

    set([FOG, AGAIN]);
    await start().click();
    // In place of its parts, as the editor is, with focus on the first story to pick.
    await expect
      .element(page.getByRole('radio', { name: 'The night the engines went', exact: true }))
      .toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Edit story' })).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { name: 'Facts' })).not.toBeInTheDocument();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(start()).toHaveFocus();

    await start().click();
    await pick('The night the engines went');
    await userEvent.keyboard('{Escape}');
    await expect.element(start()).toHaveFocus();
    await expect.element(page.getByRole('heading', { name: 'Facts' })).toBeVisible();
  });

  it('asks which is right where they disagree, shows the story it makes, and merges it, with “Undo”', async () => {
    const { changes, merges, restores } = saving();
    show([FOG, AGAIN, LOG], changes);
    await start().click();
    await pick('The night the engines went');
    const which = page.getByRole('radiogroup', { name: 'These two don’t agree. Which is right?' });
    await expect
      .element(which)
      .toHaveTextContent(
        'These two don’t agree. Which is right?' +
          'brought 40 people in on one engineIn this story' +
          'brought about 38 people in on one engineIn “The night the engines went”',
      );
    const made = page.getByRole('region', { name: 'The story it makes' });
    await expect.element(made).not.toBeInTheDocument();

    // Nothing merges until they've said which; focus goes to the question.
    await mergeButton().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Say which is right, then merge.');
    await expect
      .element(which.getByRole('radio', { name: 'brought 40 people in on one engine' }))
      .toHaveFocus();
    expect(merges).toEqual([]);

    await pick('brought about 38 people in on one engine');
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    await expect
      .element(made)
      .toHaveTextContent(
        'The story it makesIn your wordsTwo engines went down off the point. We limped in on the spare.' +
          'Factstwo engines downbrought about 38 people in on one enginea pilot boat met us at the breakwater' +
          'It will be private, as “The night the engines went” is.',
      );

    await mergeButton().click();
    expect(merges).toEqual([['s5', 's6', { [clashKey(CLASH)]: 'other' }]]);
    await expect.element(toasts()).toHaveTextContent('Stories merged.Undo');
    // Back on the story, whose words have changed, with focus on its name.
    await expect
      .element(page.getByRole('heading', { name: 'Brought the ferry in on one engine' }))
      .toHaveFocus();
    await expect.element(start()).toBeVisible();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(restores).toEqual([[FOG, AGAIN]]);
  });

  it('asks again where a fact they answered about changes before they merge', async () => {
    const { changes, merges } = saving();
    const set = show([FOG, AGAIN], changes);
    await start().click();
    await pick('The night the engines went');
    await pick('brought about 38 people in on one engine');
    await expect.element(page.getByRole('region', { name: 'The story it makes' })).toBeVisible();

    // Changed in another tab: the answer was to other words.
    set([
      FOG,
      {
        ...AGAIN,
        facts: [{ id: 'f1', text: 'brought about 36 people in on one engine', confirmed: true }],
      },
    ]);
    await expect
      .element(page.getByRole('region', { name: 'The story it makes' }))
      .not.toBeInTheDocument();
    await mergeButton().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Say which is right, then merge.');
    expect(merges).toEqual([]);
  });

  it('says why where they can’t be merged, and offers only the way back', async () => {
    const long = story('s8', {
      label: 'Wrote the whole season down',
      words: 'tide '.repeat(2_000),
    });
    show([{ ...FOG, words: 'fog '.repeat(1_000) }, LOG, long], saving().changes);
    await start().click();

    await pick('Kept the crossing log for a year');
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Together they have 41 facts, and a story keeps 40. Remove some from either story first.',
      );
    await expect.element(mergeButton()).not.toBeInTheDocument();

    await pick('Wrote the whole season down');
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Together their words are longer than a story keeps. Shorten one of them first.',
      );
    await expect.element(mergeButton()).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('stays as it was, and says so, where the merge fails', async () => {
    show(
      [FOG, AGAIN],
      saving({ merge: () => Promise.reject(new Error('The database closed')) }).changes,
    );
    await start().click();
    await pick('The night the engines went');
    await pick('brought 40 people in on one engine');
    await mergeButton().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t merge them. Try again.');
    await expectReportIt('E103', 'stories');
    await expect.element(mergeButton()).toBeEnabled();
    await expect.element(page.getByRole('region', { name: 'The story it makes' })).toBeVisible();
  });

  it('says so where “Undo” can’t put them back, and “Undo” tries again', async () => {
    let tries = 0;
    const { changes, restores } = saving();
    show([FOG, AGAIN], {
      ...changes,
      restore: (...stories) => {
        tries += 1;
        return tries === 1
          ? Promise.reject(new Error('The database closed'))
          : changes.restore(...stories);
      },
    });
    await start().click();
    await pick('The night the engines went');
    await pick('brought 40 people in on one engine');
    await mergeButton().click();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent('fillfree couldn’t put the stories back. Try again. Code E104.Undo');
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => restores).toEqual([[FOG, AGAIN]]);
  });
});
