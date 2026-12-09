import { describe, expect, it } from 'vitest';
import { levelAsked } from './level';

/* The skill a level question names (SPEC 4.14's skill check), as a made-up form words it. */

describe('a question asking their level with a skill', () => {
  it('names the skill, in the question’s own words', () => {
    expect(levelAsked('What is your level of experience with radar?')).toBe('radar');
    expect(levelAsked('Please rate your proficiency in Icelandic on a scale of 1 to 5.')).toBe(
      'Icelandic',
    );
    expect(levelAsked('Describe your familiarity with tide tables and chart work.')).toBe(
      'tide tables',
    );
    expect(levelAsked('How proficient are you in Norwegian?')).toBe('Norwegian');
    expect(levelAsked('How familiar would you say you are with the ECDIS?')).toBe('ECDIS');
    expect(levelAsked('How well do you know SeaChart? *')).toBe('SeaChart');
    expect(levelAsked('What is your current level with Morse:')).toBe('Morse');
  });

  it('names none where it asks something else', () => {
    // A knowledge test, an education level, the employer's own things, and a yes or no.
    expect(levelAsked('How would you design a rate limiter?')).toBeUndefined();
    expect(levelAsked('What is your level of education?')).toBeUndefined();
    expect(levelAsked('How familiar are you with our product?')).toBeUndefined();
    expect(levelAsked('What is your level of familiarity with the role?')).toBeUndefined();
    expect(levelAsked('Do you have experience with radar?')).toBeUndefined();
    expect(levelAsked('How comfortable are you with relocating?')).toBeUndefined();
  });

  it('names none where it asks about a list of skills', () => {
    expect(levelAsked('Please rate your proficiency in the following:')).toBeUndefined();
    expect(levelAsked('What is your level of experience with the following tools?')).toBe(
      undefined,
    );
    expect(levelAsked('How familiar are you with each of the following?')).toBeUndefined();
    expect(levelAsked('How proficient are you in any of these languages?')).toBeUndefined();
    expect(levelAsked('How well do you know all of these charts?')).toBeUndefined();
  });

  it('names none for themselves, the employer or someone’s things', () => {
    expect(levelAsked('How well do you know us?')).toBeUndefined();
    expect(levelAsked('How familiar are you with it?')).toBeUndefined();
    expect(levelAsked('How familiar are you with them?')).toBeUndefined();
    expect(levelAsked('How well do you know us, and why do you want to join?')).toBeUndefined();
    // Acronyms that look like a pronoun are still skills.
    expect(levelAsked('How familiar are you with IT security?')).toBe('IT security');
    expect(levelAsked('What is your level of experience with US GAAP?')).toBe('US GAAP');
    expect(levelAsked('How well do you know about our mission?')).toBeUndefined();
    expect(levelAsked('How familiar are you with Northwind’s products?')).toBeUndefined();
    expect(levelAsked("How familiar are you with Northwind's fleet?")).toBeUndefined();
    // The employer, where it's known, and not where it isn't.
    expect(levelAsked('How familiar are you with Northwind?', 'Northwind')).toBeUndefined();
    expect(levelAsked('How familiar are you with the Northwind ferries?', 'Northwind')).toBe(
      undefined,
    );
    expect(levelAsked('How familiar are you with radar?', 'Northwind')).toBe('radar');
  });
});
