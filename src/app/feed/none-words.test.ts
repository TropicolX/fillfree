import { describe, expect, it } from 'vitest';
import { noneFound, ofCompany } from './none-words';

const NONE = { places: ['SE'], isSearch: true, elsewhere: 0 };
const TRY = 'Try fewer words, or fewer filters.';

describe('what’s said where a search finds no job', () => {
  it('is that nothing matches, and what to try, which isn’t read out', () => {
    expect(noneFound(NONE)).toEqual({
      ...{ title: 'No jobs match this search.', says: TRY, said: 'No jobs match this search.' },
    });
  });

  it('is how many the company they named has, though none match the rest', () => {
    const at = (count: number) =>
      noneFound({ ...NONE, company: { name: 'Kelpline', count, isMixed: false } });
    const says = 'Kelpline has 1,200 jobs open, and none match the rest of your search.';
    expect(at(1_200)).toEqual({
      ...{ title: 'No jobs match this search.', says, said: `No jobs match this search. ${says}` },
    });
    expect(at(1).says).toBe(
      'Kelpline has 1 job open, and it doesn’t match the rest of your search.',
    );
  });

  it('is said over others’ jobs too, where they match and its own don’t', () => {
    const kelpline = { name: 'Kelpline', count: 3, isMixed: true };
    expect(ofCompany({ ...kelpline, foundAt: 'here' })).toBe('Kelpline has 3 jobs open');
    expect(ofCompany({ ...kelpline, foundAt: 'elsewhere' })).toBe('Kelpline has 3 jobs open');
    expect(ofCompany(kelpline)).toBe(
      'Kelpline has 3 jobs open, and none match the rest of your search',
    );
  });

  it('is that the company’s own board is empty, and how they’ll know when it isn’t', () => {
    const title = 'Kelpline has nothing on its job board right now.';
    const says = 'fillfree keeps looking. Save this search to see when it has something.';
    expect(noneFound({ ...NONE, emptyBoard: 'Kelpline' })).toEqual({
      ...{ title, says, said: `${title} ${says}` },
    });
    expect(noneFound({ ...NONE, emptyBoard: 'Kelpline', isSaved: true }).says).toBe(
      'fillfree keeps looking, and your saved search shows when it has something.',
    );
  });

  it('is how many there are in other countries, for a search or for none, first', () => {
    const company = { name: 'Kelpline', count: 3, isMixed: false };
    const two = noneFound({ ...NONE, elsewhere: 2, company, emptyBoard: 'Kelpline' });
    expect(two).toMatchObject({
      ...{ title: 'No jobs in Sweden match this search.', says: '2 in other countries do.' },
      said: 'No jobs in Sweden match this search. 2 in other countries do.',
    });
    const one = noneFound({ ...NONE, places: ['SE', 'DE'], elsewhere: 1 });
    expect(one.said).toBe(
      'No jobs in your countries match this search. 1 in another country does.',
    );
    const none = { ...NONE, isSearch: false };
    expect(noneFound({ ...none, elsewhere: 1 }).said).toBe(
      'No jobs in Sweden right now. There is 1 in another country.',
    );
    expect(noneFound({ ...none, elsewhere: 4 }).says).toBe('There are 4 in other countries.');
  });
});
