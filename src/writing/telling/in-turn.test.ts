import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Checked } from '../checked';
import type { Answering, Told } from '../write';
import { inTurn } from './in-turn';

/* Each answer of a kind told in another shape than the last (SPEC 4.14), on made-up stories. */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';

const answering = (question: string, shelf = 'stories'): Answering => ({
  question,
  entry: BankEntry.parse({
    id: 'story-1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf,
    words: 'I swapped the night rota round.',
  }) as Told,
});

const written = (shape?: string): Checked => ({
  ok: true,
  words: 'I swapped it.',
  broken: [],
  ...(shape === undefined ? {} : { shape }),
});

type Shapes = Record<string, string[]>;
type Settings = Parameters<typeof inTurn>[0];

/** The setting it's kept in, starting as `told`, or one that can't be read nor kept. */
function kept(told: Shapes | 'fails') {
  const store = { told: told === 'fails' ? {} : told };
  const settings = {
    get: () =>
      told === 'fails' ? Promise.reject(new Error('Closed.')) : Promise.resolve(store.told),
    update: (_: string, next: (all: Shapes) => Shapes) => {
      if (told === 'fails') return Promise.reject(new Error('Closed.'));
      store.told = next(store.told);
      return Promise.resolve();
    },
  } as unknown as Settings;
  return { settings, store };
}

/** What a story was written with, and what was kept after. */
async function told(from: Shapes | 'fails', asked: Answering, answer: Checked | undefined) {
  const { settings, store } = kept(from);
  let given: Answering | undefined;
  const checked = await inTurn(settings, asked, (one) => {
    given = one;
    return Promise.resolve(answer);
  });
  return { checked, used: given?.shown?.used, kept: store.told };
}

describe('the shapes a person’s answers are told in', () => {
  it('are given with the next of its kind, and its own is kept after them', async () => {
    const [kind = ''] = Object.keys((await told({}, answering(DISAGREED), written('first'))).kept);
    const from = { [kind]: ['first'], other: ['another'] };
    expect(await told(from, answering(DISAGREED), written('second'))).toEqual({
      checked: written('second'),
      used: ['first'],
      kept: { [kind]: ['first', 'second'], other: ['another'] },
    });
  });

  it('are the last six, and none for an answer that wasn’t written or has none', async () => {
    const [kind = ''] = Object.keys((await told({}, answering(DISAGREED), written('a'))).kept);
    const six = { [kind]: ['a', 'b', 'c', 'd', 'e', 'f'] };
    expect((await told(six, answering(DISAGREED), written('g'))).kept).toEqual({
      [kind]: ['b', 'c', 'd', 'e', 'f', 'g'],
    });
    for (const none of [undefined, written(), { ok: false, why: 'none good enough' } as const])
      expect((await told(six, answering(DISAGREED), none)).kept).toEqual(six);
  });

  it('are for stories: a note is written as it was', async () => {
    const note = await told({}, answering('How do you work?', 'how-i-work'), written('first'));
    expect(note).toEqual({ checked: written('first'), used: undefined, kept: {} });
  });

  it('are of its own kind, with what else it’s told beside', async () => {
    const { kept } = await told({}, answering(DISAGREED), written('first'));
    const other = await told(kept, answering('Tell us about a mistake you made.'), undefined);
    expect(other.used).toEqual([]);
    let shown: Answering['shown'];
    await inTurn(
      { get: () => Promise.resolve({}), update: () => Promise.resolve() } as unknown as Settings,
      { ...answering(DISAGREED), shown: { beside: ['I like it.'] } },
      (one) => {
        shown = one.shown;
        return Promise.resolve(undefined);
      },
    );
    expect(shown).toEqual({ beside: ['I like it.'], used: [] });
  });

  it('never keep a story from being written, where they can’t be read or kept', async () => {
    const { checked, used } = await told('fails', answering(DISAGREED), written('first'));
    expect(checked).toEqual(written('first'));
    expect(used).toEqual([]);
  });
});
