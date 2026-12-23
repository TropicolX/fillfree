import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Toasts } from '../../ui/components/Toast';
import type { DraftChange } from '../../writing/draft-change';
import type { Voice, VoiceChoice } from '../../writing/voice';
import { HowYouWrite, type HowYouWriteNow } from './HowYouWrite';

/* Settings' "How fillfree writes as you" on its own, over a stand-in for what it reads and keeps. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** What a made-up deckhand's writing shows: all but whether their words are formal. */
const FOUND: Voice = {
  sentences: { words: 8 },
  contractions: { uses: true, like: ['we’d', 'wasn’t'] },
  spelling: { british: true, like: ['organised', 'colour'] },
  self: 'mostly-i',
};

/** A save the test settles itself, in its own time: it lands, or it fails. */
interface Held {
  land: () => void;
  fail: () => void;
}

/** A draft a made-up deckhand changed, the `at`th kept. */
const changeAt = (at: number): DraftChange => ({
  id: `change-${String(at)}`,
  createdAt: at,
  updatedAt: at,
  profileId: 'p1',
  entryId: 'story-fog',
  question: 'Tell us about a time you took the lead.',
  kind: 'a-time-when',
  theme: 'lead',
  drafted: 'I led the crossing through thick fog, steering by radar alone.',
  filled: 'I took us across in thick fog, on the radar alone.',
});

/**
 * The section over what it reads, with what it was told to keep, and saves that fail if said, or
 * that wait, if held, for the test to settle each. It keeps `drafts` changes, which "Forget them"
 * takes away and "Undo" puts back, each failing if said.
 */
function show(
  now: Partial<HowYouWriteNow> = {},
  {
    failing = false,
    unreadable = false,
    held = false,
    drafts = 0,
    forgetFails = false,
    putBackFails = false,
  } = {},
) {
  let store = Array.from({ length: drafts }, (_, at) => changeAt(at + 1));
  const putBacks: (readonly DraftChange[])[] = [];
  const chosen: [string, VoiceChoice[keyof VoiceChoice] | undefined][] = [];
  const polished: string[] = [];
  const saves: Held[] = [];
  const saved = () => {
    if (held) {
      return new Promise<void>((resolve, reject) => {
        saves.push({
          land: () => {
            resolve();
          },
          fail: () => {
            reject(new Error('IndexedDB closed'));
          },
        });
      });
    }
    return failing ? Promise.reject(new Error('IndexedDB closed')) : Promise.resolve();
  };
  const read = () =>
    unreadable
      ? Promise.reject(new Error('IndexedDB closed'))
      : Promise.resolve({
          voice: FOUND,
          chosen: {},
          polish: 'polish' as const,
          changed: store.length,
          ...now,
        });
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        Fragment,
        null,
        createElement(HowYouWrite, {
          read,
          choose: (trait, value) => {
            chosen.push([trait, value]);
            return saved();
          },
          setPolish: (polish) => {
            polished.push(polish);
            return saved();
          },
          forget: () => {
            if (forgetFails) return Promise.reject(new Error('IndexedDB closed'));
            const gone = store;
            store = [];
            return Promise.resolve(gone);
          },
          putBack: (changes) => {
            if (putBackFails) return Promise.reject(new Error('IndexedDB closed'));
            putBacks.push(changes);
            store = [...changes];
            return Promise.resolve();
          },
        }),
        createElement(Toasts),
      ),
    );
  });
  return { chosen, polished, saves, putBacks, kept: () => store };
}

const radio = (name: string) => page.getByRole('radio', { name, exact: true });
const row = (name: string) => page.getByRole('radiogroup', { name });
/** Presses one by its words, as a person does: the radio itself is hidden. */
const press = (name: string) => userEvent.click(page.getByText(name, { exact: true }));

describe('settings’ “How fillfree writes as you”', () => {
  it('asks how much fillfree changes their words, “Polish it” until they say, and keeps a new choice', async () => {
    const { polished } = show();

    await expect.element(radio('Polish it')).toBeChecked();
    await expect
      .element(radio('Polish it'))
      .toHaveAccessibleDescription(
        'Keeps your meaning and your words where it can, fixes the grammar, and follows your spelling.',
      );
    await expect
      .element(radio('Keep it close to how I said it'))
      .toHaveAccessibleDescription(
        'Keeps your words and the way you put them, and fixes only what’s wrong.',
      );

    await press('Keep it close to how I said it');
    await expect.element(radio('Keep it close to how I said it')).toBeChecked();
    expect(polished).toEqual(['close']);
  });

  it('lights what fillfree found, each row described in their own words, and what it uses where it can’t tell', async () => {
    show();

    await expect.element(radio('Short')).toBeChecked();
    await expect
      .element(row('Sentences'))
      .toHaveAccessibleDescription('From your writing: about 8 words a sentence.');
    await expect.element(radio('Use them')).toBeChecked();
    await expect
      .element(row('Contractions'))
      .toHaveAccessibleDescription('From your writing, like “we’d” and “wasn’t”.');
    await expect.element(radio('British')).toBeChecked();
    await expect
      .element(row('Spelling'))
      .toHaveAccessibleDescription('From your writing, like “organised” and “colour”.');
    await expect.element(radio('Mostly “I”')).toBeChecked();
    await expect.element(row('“I” or “we”')).toHaveAccessibleDescription('From your writing.');

    // Their writing doesn't show it, so the row lights what every request asks for.
    await expect.element(radio('Everyday')).toBeChecked();
    await expect
      .element(row('Words'))
      .toHaveAccessibleDescription('What fillfree uses until it can tell from your writing.');
  });

  it('keeps a pill they press as their choice, and gives it back with “Let fillfree work it out”', async () => {
    const { chosen } = show();

    await press('American');
    await expect.element(radio('American')).toBeChecked();
    await expect.element(row('Spelling')).toHaveAccessibleDescription('Your choice.');
    expect(chosen).toEqual([['spelling', 'american']]);

    await page.getByRole('button', { name: 'Let fillfree work it out for your spelling' }).click();
    await expect.element(radio('British')).toBeChecked();
    await expect
      .element(row('Spelling'))
      .toHaveAccessibleDescription('From your writing, like “organised” and “colour”.');
    await expect
      .element(page.getByRole('button', { name: /^Let fillfree/ }))
      .not.toBeInTheDocument();
    // The link has gone, so the row's lit pill takes the focus.
    await expect.element(radio('British')).toHaveFocus();
    expect(chosen).toEqual([
      ['spelling', 'american'],
      ['spelling', undefined],
    ]);
  });

  it('keeps what fillfree found as their choice when they press its lit pill', async () => {
    const { chosen } = show();

    await press('Short');
    await expect.element(row('Sentences')).toHaveAccessibleDescription('Your choice.');
    expect(chosen).toEqual([['sentences', 'short']]);
    // Pressed again, it's theirs already: nothing more is kept.
    await press('Short');
    expect(chosen).toEqual([['sentences', 'short']]);
  });

  it('where it can’t tell yet, lights what fillfree uses, and folds the rows with nothing to light into one line', async () => {
    show({ voice: {}, chosen: { spelling: 'american' } });

    for (const [name, lit] of [
      ['Contractions', 'Use them'],
      ['Words', 'Everyday'],
    ] as const) {
      await expect.element(radio(lit)).toBeChecked();
      await expect
        .element(row(name))
        .toHaveAccessibleDescription('What fillfree uses until it can tell from your writing.');
    }
    await expect.element(radio('American')).toBeChecked();
    await expect.element(row('Spelling')).toHaveAccessibleDescription('Your choice.');
    // Sentences and "I" or "we" have nothing to light: no pills, one line naming them.
    await expect.element(row('Sentences')).not.toBeInTheDocument();
    await expect.element(row('“I” or “we”')).not.toBeInTheDocument();
    const fold = page.getByRole('button', { name: 'Choose them myself' });
    await expect
      .element(fold)
      .toHaveAccessibleDescription(
        'Not enough of your writing to tell yet: Sentences and “I” or “we”.',
      );
    await expect.element(page.getByText(/hasn’t enough of your writing/)).not.toBeInTheDocument();
  });

  it('opens the folded rows in their places, nothing lit, with the focus on the first', async () => {
    show({ voice: {}, chosen: { spelling: 'american' } });

    await page.getByRole('button', { name: 'Choose them myself' }).click();
    await expect.element(row('Sentences')).toBeInTheDocument();
    const names = page
      .getByRole('radiogroup')
      .elements()
      .map((group) => group.getAttribute('aria-label'));
    expect(names.slice(-5)).toEqual([
      'Sentences',
      'Contractions',
      'Spelling',
      'Words',
      '“I” or “we”',
    ]);
    for (const name of ['Sentences', '“I” or “we”']) {
      await expect
        .element(row(name))
        .toHaveAccessibleDescription('Not enough of your writing to tell yet.');
    }
    for (const name of ['Short', 'Medium', 'Long', '“I”', 'Mostly “I”', '“We” as often']) {
      await expect.element(radio(name)).not.toBeChecked();
    }
    await expect.element(radio('Short')).toHaveFocus();
    await expect
      .element(page.getByRole('button', { name: /^Choose (them|it) myself$/ }))
      .not.toBeInTheDocument();
  });

  it('names one folded row as “it”, and keeps a row given back to nothing where it is', async () => {
    const { chosen } = show({ voice: {}, chosen: { spelling: 'american', self: 'i' } });

    await expect
      .element(page.getByRole('button', { name: 'Choose it myself' }))
      .toHaveAccessibleDescription('Not enough of your writing to tell yet: Sentences.');

    await page.getByRole('button', { name: 'Let fillfree work it out for your spelling' }).click();
    await expect
      .element(row('Spelling'))
      .toHaveAccessibleDescription('Not enough of your writing to tell yet.');
    await expect.element(radio('British')).not.toBeChecked();
    await expect.element(radio('American')).not.toBeChecked();
    await expect.element(radio('British')).toHaveFocus();
    // Only the row given back stays; the one never shown is still in the line.
    await expect
      .element(page.getByRole('button', { name: 'Choose it myself' }))
      .toHaveAccessibleDescription('Not enough of your writing to tell yet: Sentences.');
    expect(chosen).toEqual([['spelling', undefined]]);
  });

  it('keeps what fillfree uses as their choice when they press it, and gives it back to that', async () => {
    const { chosen } = show({ voice: {} });

    await press('Everyday');
    await expect.element(row('Words')).toHaveAccessibleDescription('Your choice.');
    expect(chosen).toEqual([['tone', 'everyday']]);

    await page.getByRole('button', { name: 'Let fillfree work it out for your words' }).click();
    await expect.element(radio('Everyday')).toBeChecked();
    await expect
      .element(row('Words'))
      .toHaveAccessibleDescription('What fillfree uses until it can tell from your writing.');
    await expect.element(radio('Everyday')).toHaveFocus();
    expect(chosen).toEqual([
      ['tone', 'everyday'],
      ['tone', undefined],
    ]);
  });

  it('puts a choice back as it was where it doesn’t save, and says so', async () => {
    show({}, { failing: true });

    await press('American');
    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
    await expect.element(radio('British')).toBeChecked();
    await expect
      .element(row('Spelling'))
      .toHaveAccessibleDescription('From your writing, like “organised” and “colour”.');
  });

  it('keeps a later change to a row where an earlier save of it fails', async () => {
    const { chosen, saves } = show({}, { held: true });

    await press('American');
    await press('British');
    expect(chosen).toEqual([
      ['spelling', 'american'],
      ['spelling', 'british'],
    ]);
    saves[0]?.fail();
    saves[1]?.land();

    // Something to wait on, drawn after the above: a polish change that doesn't save goes back.
    await press('Keep it close to how I said it');
    await expect.element(radio('Keep it close to how I said it')).toBeChecked();
    saves[2]?.fail();
    await expect.element(radio('Polish it')).toBeChecked();

    await expect.element(radio('British')).toBeChecked();
    await expect.element(row('Spelling')).toHaveAccessibleDescription('Your choice.');
  });

  it('puts a setting back to what last saved where its latest change doesn’t save', async () => {
    const { saves } = show({}, { held: true });

    await press('American');
    saves[0]?.land();
    await press('British');
    saves[1]?.fail();
    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expect.element(radio('American')).toBeChecked();
    await expect.element(row('Spelling')).toHaveAccessibleDescription('Your choice.');

    await press('Keep it close to how I said it');
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    saves[2]?.land();
    await press('Polish it');
    saves[3]?.fail();
    await expect.element(page.getByRole('alert')).toBeInTheDocument();
    await expect.element(radio('Keep it close to how I said it')).toBeChecked();
  });

  it('puts a setting back to what it read, never to a change that didn’t save either', async () => {
    const { saves } = show({ chosen: { spelling: 'american' }, polish: 'close' }, { held: true });

    await press('British');
    await page.getByRole('button', { name: 'Let fillfree work it out for your spelling' }).click();
    await expect
      .element(row('Spelling'))
      .toHaveAccessibleDescription('From your writing, like “organised” and “colour”.');
    saves[0]?.fail();
    saves[1]?.fail();
    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expect.element(radio('American')).toBeChecked();
    await expect.element(row('Spelling')).toHaveAccessibleDescription('Your choice.');

    await press('Polish it');
    await press('Keep it close to how I said it');
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    saves[2]?.fail();
    saves[3]?.fail();
    await expect.element(page.getByRole('alert')).toBeInTheDocument();
    await expect.element(radio('Keep it close to how I said it')).toBeChecked();
  });

  it('says so where the settings can’t be read', async () => {
    show({}, { unreadable: true });

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read these settings. Reload the page to try again.');
    await expectReportIt('E108', 'settings');
    await expect.element(radio('Polish it')).not.toBeInTheDocument();
  });

  it('says how many drafts they changed it learns from, and that the latest go to their AI', async () => {
    show({}, { drafts: 3 });
    const line =
      'Learned from 3 drafts you changed. Your latest changes go to your AI as examples when it answers a similar question.';
    await expect.element(page.getByText(line)).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Forget them' }))
      .toHaveAccessibleDescription(line);
  });

  it('says “1 draft” for one, and nothing of drafts where none is kept', async () => {
    show({}, { drafts: 1 });
    await expect.element(page.getByText(/^Learned from 1 draft you changed\./u)).toBeVisible();

    root?.unmount();
    show();
    await expect.element(radio('Polish it')).toBeChecked();
    expect(page.getByText(/Learned from/u).elements()).toHaveLength(0);
    expect(page.getByRole('button', { name: 'Forget them' }).elements()).toHaveLength(0);
  });

  it('forgets them at once, the focus on its title, and “Undo” puts them back as they were', async () => {
    const { putBacks, kept } = show({}, { drafts: 3 });
    const before = [changeAt(1), changeAt(2), changeAt(3)];

    await userEvent.click(page.getByRole('button', { name: 'Forget them' }));
    await expect.element(page.getByText('fillfree forgot the 3 drafts you changed.')).toBeVisible();
    expect(kept()).toEqual([]);
    await expect.element(page.getByText(/Learned from/u)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('heading', { name: 'How fillfree writes as you' }))
      .toHaveFocus();

    // Put back as they were, with the focus on "Forget them" again, as on a story put back.
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    expect(putBacks).toEqual([before]);
    expect(kept()).toEqual(before);
    await expect.element(page.getByText(/^Learned from 3 drafts you changed\./u)).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Forget them' })).toHaveFocus();
  });

  it('says “the draft” where it forgot one, and that it couldn’t put it back where “Undo” fails', async () => {
    show({}, { drafts: 1, putBackFails: true });

    await userEvent.click(page.getByRole('button', { name: 'Forget them' }));
    await expect.element(page.getByText('fillfree forgot the draft you changed.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByText('fillfree couldn’t put them back. Try again. Code E112.'))
      .toBeVisible();
    await expect.element(page.getByText(/Learned from/u)).not.toBeInTheDocument();
  });

  it('keeps the line and says so where they can’t be forgotten', async () => {
    const { kept } = show({}, { drafts: 2, forgetFails: true });

    await userEvent.click(page.getByRole('button', { name: 'Forget them' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t forget them. Try again.');
    await expectReportIt('E111', 'settings');
    expect(kept()).toHaveLength(2);
    await expect.element(page.getByText(/^Learned from 2 drafts you changed\./u)).toBeVisible();
  });
});
