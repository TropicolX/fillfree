import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import { storyRow } from './story-rows';

/* A made-up deck officer's stories, as the Stories page lists them. */

const story = (over: Partial<BankEntry>) =>
  BankEntry.parse({
    id: 's1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    ...over,
  });

describe('a kept story as the Stories page lists it', () => {
  it('is its label, with where it happened and how many facts they confirmed', () => {
    expect(
      storyRow(
        story({
          label: 'Crossed in fog',
          where: { kind: 'job', name: 'Harbour Ferries' },
          facts: [
            { id: 'f1', text: 'two engines down', confirmed: true },
            { id: 'f2', text: 'brought 40 people in', confirmed: true },
            { id: 'f3', text: 'in under an hour', confirmed: false },
          ],
        }),
      ),
    ).toEqual({
      id: 's1',
      title: 'Crossed in fog',
      meta: 'Harbour Ferries\u00a0· 2 facts',
      on: '',
    });
    expect(
      storyRow(
        story({ label: 'Crossed in fog', facts: [{ id: 'f1', text: 'two', confirmed: true }] }),
      ),
    ).toEqual({ id: 's1', title: 'Crossed in fog', meta: '1 fact', on: '' });
  });

  it('says it’s private where it’s kept out of answers', () => {
    expect(
      storyRow(
        story({
          label: 'Crossed in fog',
          where: { kind: 'job', name: 'Harbour Ferries' },
          facts: [{ id: 'f1', text: 'two engines down', confirmed: true }],
          private: true,
        }),
      ).meta,
    ).toBe('Harbour Ferries\u00a0· 1 fact\u00a0· Private');
    expect(storyRow(story({ private: true })).meta).toBe('Private');
  });

  it('is named by its first confirmed fact, else its words, where it has no label', () => {
    expect(
      storyRow(
        story({
          facts: [
            { id: 'f1', text: 'in under an hour', confirmed: false },
            { id: 'f2', text: 'ran 4 night crossings', confirmed: true },
          ],
        }),
      ).title,
    ).toBe('Ran 4 night crossings');
    expect(storyRow(story({ words: 'The radar went down  mid-crossing.' })).title).toBe(
      'The radar went down mid-crossing.',
    );
    // Their words cut at a word, to a line.
    const long =
      'The radar went down in the middle of the night crossing, so I steered by the chart and ' +
      'the lights on the shore until we were in.';
    const title = storyRow(story({ words: long })).title;
    expect(title).toBe(
      'The radar went down in the middle of the night crossing, so I steered by the…',
    );
    expect(title.length).toBeLessThanOrEqual(80);
  });

  it('says it was started where nothing of it was told, and nothing under it with nothing known', () => {
    expect(storyRow(story({}))).toEqual({
      id: 's1',
      title: 'A story you started',
      meta: '',
      on: '',
    });
  });

  it('says how many applications used it, before "Private"', () => {
    expect(storyRow(story({ uses: [{ applicationId: 'a1', at: 1 }] })).meta).toBe(
      'Used in 1 application',
    );
    expect(
      storyRow(
        story({
          where: { kind: 'job', name: 'Harbour Ferries' },
          facts: [{ id: 'f1', text: 'two engines down', confirmed: true }],
          uses: [
            { applicationId: 'a1', at: 1 },
            { applicationId: 'a2', at: 2 },
          ],
          private: true,
        }),
      ).meta,
    ).toBe('Harbour Ferries\u00a0· 1 fact\u00a0· Used in 2 applications\u00a0· Private');
  });

  it('names the common questions it’s on, the first in their order and how many more', () => {
    expect(storyRow(story({ questionKinds: ['a-time-when'] })).on).toBe('');
    expect(storyRow(story({ questionKinds: ['a-time-when', 'lead'] })).on).toBe('Taking the lead');
    expect(storyRow(story({ questionKinds: ['helping', 'a-time-when', 'lead'] })).on).toBe(
      'Taking the lead and 1 more',
    );
    expect(
      storyRow(story({ questionKinds: ['proud', 'mistake', 'deadline', 'a-time-when'] })).on,
    ).toBe('A mistake and 2 more');
  });
});
