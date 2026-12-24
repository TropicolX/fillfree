import { describe, expect, it } from 'vitest';
import { heardOnce } from './heard-once';

/* A story's hearing, kept for its card's life, with an AI that answers as each test says. */

const CREW = 'I ran the handover with Tunde.';
const PEOPLE = [{ name: 'Tunde', as: 'a colleague' }];

describe('what a story card has heard', () => {
  it('sends the same story once, and again where its words or who’s in it changed', async () => {
    const card = heardOnce();
    const sent: string[] = [];
    const hear = (words: string) => {
      sent.push(words);
      return Promise.resolve(['ran the handover']);
    };
    expect(card.known(CREW, PEOPLE)).toBeUndefined();
    // Twice at once, as where they go back while it's being read, and once after it's heard.
    const [first, second] = [card.hear(CREW, PEOPLE, hear), card.hear(CREW, [...PEOPLE], hear)];
    expect(await Promise.all([first, second])).toEqual([
      ['ran the handover'],
      ['ran the handover'],
    ]);
    await card.hear(CREW, PEOPLE, hear);
    expect(sent).toEqual([CREW]);
    expect(card.known(CREW, PEOPLE)).toEqual(['ran the handover']);

    expect(card.known(CREW, [])).toBeUndefined();
    await card.hear(CREW, [], hear);
    await card.hear('I ran it alone.', [], hear);
    expect(sent).toEqual([CREW, CREW, 'I ran it alone.']);
    expect(card.known(CREW, [])).toBeUndefined();
  });

  it('keeps it as they fixed it', async () => {
    const card = heardOnce();
    // Nothing heard yet, so nothing to fix.
    card.fix(['led the handover']);
    expect(card.known(CREW, PEOPLE)).toBeUndefined();
    await card.hear(CREW, PEOPLE, () => Promise.resolve(['ran the handover']));
    card.fix(['led the handover']);
    expect(card.known(CREW, PEOPLE)).toEqual(['led the handover']);
  });

  it('tries one that failed again', async () => {
    const card = heardOnce();
    const failing = () => Promise.reject(new Error('No AI answered.'));
    await expect(card.hear(CREW, PEOPLE, failing)).rejects.toThrow('No AI answered.');
    expect(card.known(CREW, PEOPLE)).toBeUndefined();
    expect(await card.hear(CREW, PEOPLE, () => Promise.resolve([]))).toEqual([]);
    expect(card.known(CREW, PEOPLE)).toEqual([]);
  });

  it('forgets nothing of a new story where the one before it fails late', async () => {
    const card = heardOnce();
    let fail: () => void = () => undefined;
    const late = card.hear(
      CREW,
      PEOPLE,
      () =>
        new Promise((_, reject) => {
          fail = () => {
            reject(new Error('No AI answered.'));
          };
        }),
    );
    await card.hear('I ran it alone.', [], () => Promise.resolve(['ran it alone']));
    fail();
    await expect(late).rejects.toThrow();
    expect(card.known('I ran it alone.', [])).toEqual(['ran it alone']);
  });
});
