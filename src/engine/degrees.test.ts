import { describe, expect, it } from 'vitest';
import { degreeLevel, sameDegree } from './degrees';

/* A degree by what it means, however a resume or a form writes it. */

describe('a degree’s level', () => {
  it('is read however it’s written, dots, case and the rest of its words aside', () => {
    expect(
      ['B.A. Design', 'BSc (Hons)', 'Bachelor of Arts', "Bachelor's (Ordinary)", 'B.Eng.'].map(
        degreeLevel,
      ),
    ).toEqual(['bachelor', 'bachelor', 'bachelor', 'bachelor', 'bachelor']);
    expect(['M.Sc.', 'MBA', "Master's", 'MPhil'].map(degreeLevel)).toEqual([
      'master',
      'master',
      'master',
      'master',
    ]);
    expect(['Ph.D.', 'Doctorate', 'DPhil'].map(degreeLevel)).toEqual([
      'doctorate',
      'doctorate',
      'doctorate',
    ]);
    expect(["Associate's", 'A.A.S.'].map(degreeLevel)).toEqual(['associate', 'associate']);
  });

  it('is none for words that aren’t a degree', () => {
    expect(['Design', 'High school diploma', 'Baker', 'Massachusetts'].map(degreeLevel)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('the choice that’s the same degree', () => {
  const same = (choices: string[], degree: string) =>
    sameDegree(choices, (choice) => choice, degree);

  it('is the one choice of a list of degrees at the same level', () => {
    expect(same(["Associate's", "Bachelor's", "Master's", 'Doctorate'], 'B.A.')).toBe("Bachelor's");
    expect(same(['High school', "Bachelor's (Hons)", "Master's (Taught)"], 'MSc')).toBe(
      "Master's (Taught)",
    );
  });

  it('is none where two choices are that level, or none is', () => {
    expect(same(['Bachelor of Arts', 'Bachelor of Music', 'Master of Arts'], 'B.A.')).toBe(
      undefined,
    );
    expect(same(["Associate's", "Master's", 'Doctorate'], 'B.A.')).toBe(undefined);
  });

  it('is none in a list that isn’t of degrees, so a state’s “MA” is no master’s', () => {
    expect(same(['Maine', 'Maryland', "Master's"], 'MA')).toBe(undefined);
    expect(same(['Yes', 'No'], 'B.A.')).toBe(undefined);
  });
});
