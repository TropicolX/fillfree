import { describe, expect, it } from 'vitest';
import { sparksFor } from './sparks';

describe('the story card’s sparks', () => {
  it('fits three to the question’s theme', () => {
    expect(sparksFor('Tell us about a time you disagreed with a teammate.')).toEqual([
      'You and a teammate saw it differently',
      'A plan you pushed back on',
      'Someone who wanted something else',
    ]);
    expect(sparksFor('Describe a time a project went wrong.')[0]).toBe(
      'Something you shipped that broke',
    );
    expect(sparksFor('Tell us about a time you took the lead.')[0]).toBe(
      'You took charge when no one else did',
    );
    expect(sparksFor('Describe a time you had to learn something quickly.')[0]).toBe(
      'You learned a tool in a week',
    );
    expect(sparksFor('Tell us about a time you worked under pressure.')[0]).toBe(
      'A launch with days to spare',
    );
    expect(sparksFor('What accomplishment are you most proud of?')[0]).toBe(
      'Something you built that people use',
    );
    expect(sparksFor('Describe a time you helped a colleague.')[0]).toBe(
      'Someone was stuck and you stepped in',
    );
  });

  it('finds a theme in any form of its word, and a pressure question under the deadline’s', () => {
    expect(sparksFor('Tell us about a time you were leading a project.')[0]).toBe(
      'You took charge when no one else did',
    );
    expect(sparksFor('Describe a time you were learning a new system.')[0]).toBe(
      'You learned a tool in a week',
    );
    expect(sparksFor('What are your greatest achievements?')[0]).toBe(
      'Something you built that people use',
    );
    expect(sparksFor('Tell us about a time you mentored someone.')[0]).toBe(
      'Someone was stuck and you stepped in',
    );
    expect(sparksFor('Describe a time you had to act quickly under pressure.')[0]).toBe(
      'A launch with days to spare',
    );
  });

  it('gives prompts that fit most stories where the question names no theme', () => {
    expect(sparksFor('Walk us through a situation you are glad you were part of.')).toEqual([
      'Someone was stuck and you stepped in',
      'Something went wrong, and you handled it',
      'You changed someone’s mind',
    ]);
  });

  it('offers the first three of their AI’s taps for a question on no theme, where it gave some', () => {
    const taps = ['A late crossing', 'A new deckhand', 'A storm warning', 'A missed tide'];
    const onNone = 'What will you bring to the crossings?';

    expect(sparksFor(onNone, taps)).toEqual(taps.slice(0, 3));
    expect(sparksFor(onNone, [])).toEqual(sparksFor(onNone));
    expect(sparksFor('Tell us about a time you disagreed with a teammate.', taps)[0]).toBe(
      'You and a teammate saw it differently',
    );
  });

  it('never gives the question back as a spark', () => {
    const question = 'Tell us about a time you disagreed with a teammate.';
    expect(sparksFor(question)).not.toContain(question);
    expect(sparksFor(question)).toHaveLength(3);
  });
});
