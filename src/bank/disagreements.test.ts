import { describe, expect, it } from 'vitest';
import { disagreementsIn, settledOf } from './disagreements';
import { BankEntry } from './entry';

let next = 0;

/** A story at Swift Parcels with the given confirmed facts, unless told otherwise. */
function story(
  facts: string[],
  more: Partial<{
    where: string;
    when: { start: string | null; end: string | null };
    confirmed: boolean;
  }> = {},
): BankEntry {
  next++;
  return BankEntry.parse({
    id: `s${String(next)}`,
    createdAt: next,
    updatedAt: next,
    shelf: 'stories',
    profileId: null,
    facts: facts.map((text, index) => ({
      id: `s${String(next)}-f${String(index)}`,
      text,
      confirmed: more.confirmed ?? true,
    })),
    where: { kind: 'job', name: more.where ?? 'Swift Parcels' },
    when: more.when ?? null,
  });
}

const texts = (entries: BankEntry[]) =>
  disagreementsIn(entries).map(({ first, second }) => [first.fact.text, second.fact.text]);

describe('finding entries that disagree', () => {
  it('finds two facts about the same place that differ only in a number', () => {
    const four = story(['led 4 people', 'shipped two weeks early']);
    const six = story(['led 6 people']);

    expect(disagreementsIn([four, six])).toEqual([
      {
        first: { entryId: four.id, fact: four.facts[0] },
        second: { entryId: six.id, fact: six.facts[0] },
      },
    ]);
  });

  it('reads "about 12%" as 12%, and a thousands separator as no difference', () => {
    expect(texts([story(['conversion up about 12%']), story(['conversion up 12%'])])).toEqual([]);
    expect(texts([story(['1,200 users a day']), story(['1200 users a day'])])).toEqual([]);
    expect(texts([story(['conversion up about 12%']), story(['conversion up 15%'])])).toEqual([
      ['conversion up about 12%', 'conversion up 15%'],
    ]);
  });

  it('leaves alone other places, other times, facts not yet confirmed, and facts with no number', () => {
    expect(
      texts([story(['led 4 people']), story(['led 6 people'], { where: 'Bolu Stores' })]),
    ).toEqual([]);
    expect(
      texts([
        story(['led 4 people'], { when: { start: '2019', end: '2020' } }),
        story(['led 6 people'], { when: { start: '2023-01', end: null } }),
      ]),
    ).toEqual([]);
    expect(texts([story(['led 4 people']), story(['led 6 people'], { confirmed: false })])).toEqual(
      [],
    );
    expect(texts([story(['led the team']), story(['led the team'])])).toEqual([]);
  });

  it('counts times that overlap, or that one entry never gave, as the same time', () => {
    expect(
      texts([
        story(['led 4 people'], { when: { start: '2021', end: '2023' } }),
        story(['led 6 people'], { when: { start: '2022-06', end: '2022-09' } }),
        story(['led 5 people']),
      ]),
    ).toEqual([
      ['led 4 people', 'led 6 people'],
      ['led 4 people', 'led 5 people'],
      ['led 6 people', 'led 5 people'],
    ]);
  });
});

describe('the bank as fillfree writes from it', () => {
  const facts = (entries: readonly BankEntry[]) =>
    entries.map(({ id, facts: theirs }) => [id, theirs.map(({ text }) => text)]);

  it('leaves out both facts of a disagreement, and an entry left with none', () => {
    const four = story(['led 4 people', 'shipped two weeks early']);
    const six = story(['led 6 people']);
    const other = story(['led 9 people'], { where: 'Bolu Stores' });

    expect(facts(settledOf([four, six, other]))).toEqual([
      [four.id, ['shipped two weeks early']],
      [other.id, ['led 9 people']],
    ]);
  });

  it('keeps the bank as it is where nothing disagrees, as once the person has said which', () => {
    const bank = [story(['led 4 people']), story(['led 4 people', 'shipped early'])];

    expect(settledOf(bank)).toBe(bank);
  });
});
