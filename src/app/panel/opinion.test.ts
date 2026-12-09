import { describe, expect, it } from 'vitest';
import { kindFromWording } from '../../questions/kinds';
import { aboutTheirProduct, opinionAsks, opinionDraft, SOMETHING_ELSE } from './opinion';

/* An opinion (SPEC 4.14; DESIGN 6): the card's questions, and a draft only of a view they gave. */

const PRODUCT = 'If you could change one thing about our app, what would it be?';
const PAIRING = 'What is your take on pair programming?';

describe('the opinion card', () => {
  it('asks whether they’ve used it first, where the question is about the employer’s product', () => {
    expect(kindFromWording(PRODUCT)).toBe('opinion');
    const { asks } = opinionAsks(PRODUCT, ['Faster search', 'Fewer steps to book']);

    expect(asks.map(({ prompt }) => prompt)).toEqual(['Have you used it?', 'Which is closest?']);
    expect(asks[0]?.choices.map(({ words }) => words)).toEqual(['Yes', 'A little', 'Not yet']);
    expect(asks[1]?.choices.map(({ words }) => words)).toEqual([
      'Faster search',
      'Fewer steps to book',
      SOMETHING_ELSE,
    ]);
  });

  it('asks only for the line where there’s nothing to ask first and no views to offer', () => {
    const { asks, lineLabel } = opinionAsks(PAIRING);

    expect(asks).toEqual([]);
    expect(lineLabel).toBe('Your view, in a line');
    // No tap could make a draft there, so "Write it" asks for the line alone.
    expect(opinionAsks(PAIRING).emptyWords).toBe('Write your view in a line.');
    expect(opinionAsks(PAIRING, ['For it']).emptyWords).toBeUndefined();
    expect(opinionAsks(PAIRING, ['For it', 'It depends']).lineLabel).toBe('Why, in a line');
  });

  it('knows a question about the employer’s own product', () => {
    expect(aboutTheirProduct('What would you improve about our onboarding flow?')).toBe(true);
    expect(aboutTheirProduct('Which feature of our platform would you add first?')).toBe(true);
    expect(aboutTheirProduct('What would you change about our mobile app?')).toBe(true);
    expect(aboutTheirProduct(PAIRING)).toBe(false);
    // Changing something of theirs that isn't a product is no question about using it.
    expect(aboutTheirProduct('What would you change about our hiring process?')).toBe(false);
    expect(aboutTheirProduct('If you could improve one thing about our team culture, what?')).toBe(
      false,
    );
    expect(aboutTheirProduct('Do you think estimates are worth the time they take?')).toBe(false);
  });
});

describe('the opinion draft', () => {
  it('writes nothing where they picked no view and wrote no line, whatever else they tapped', () => {
    expect(opinionDraft({ used: ['Yes'] }, '')).toBe('');
    expect(opinionDraft({ view: [SOMETHING_ELSE] }, '  ')).toBe('');
    expect(opinionDraft({}, '')).toBe('');
  });

  it('says whether they’ve used it, then the view they picked, then their line', () => {
    expect(
      opinionDraft(
        { used: ['A little'], view: ['Fewer steps to book'] },
        'Booking a crossing took me four screens',
      ),
    ).toBe('I’ve used it a little. Fewer steps to book. Booking a crossing took me four screens.');
    expect(opinionDraft({ used: ['Not yet'] }, 'I’d start with the timetable page')).toBe(
      'I haven’t used it yet. I’d start with the timetable page.',
    );
    expect(opinionDraft({ view: [SOMETHING_ELSE] }, 'Pairing works best for hard bugs')).toBe(
      'Pairing works best for hard bugs.',
    );
    // A line typed small starts its sentence with a capital.
    expect(
      opinionDraft({ view: ['Fewer steps to book'] }, 'mostly because it took four screens'),
    ).toBe('Fewer steps to book. Mostly because it took four screens.');
  });
});
