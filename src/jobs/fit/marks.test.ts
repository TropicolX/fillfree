import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../../boards/description';
import type { JobFit } from './fit';
import { inTurn, marksIn, runsOf } from './marks';

const part = (heading: string, ...lines: string[]): PostingPart => ({ headings: [heading], lines });

const fit = (more: Partial<JobFit>): JobFit => ({
  score: 50,
  fits: [],
  gaps: [],
  words: [],
  ...more,
});

/** Each mark as its words, whether the profile has them, and its part and line. */
const marked = (parts: readonly PostingPart[], of: Partial<JobFit>) =>
  marksIn(parts, fit(of)).map(({ part: place, at, from, to, has }) => [
    parts[place]?.lines[at]?.slice(from, to),
    has,
    `${String(place)}.${String(at)}`,
  ]);

const saysIt = (text: string, term: string) =>
  runsOf(text, term).map(({ from, to }) => text.slice(from, to));

describe('where a text says a term', () => {
  it('finds it as the fit compares it: any case, accents or hyphens, singular or plural', () => {
    expect(saysIt('Boards, a board and the onboarding', 'board')).toEqual(['Boards', 'board']);
    expect(saysIt('Route-planning, then ROUTE  planning', 'route planning')).toEqual([
      'Route-planning',
      'ROUTE  planning',
    ]);
    expect(saysIt('A résumé to read', 'resume')).toEqual(['résumé']);
    // As a page may write it, each accent a character of its own.
    const apart = 'résumé'.normalize('NFD');
    expect(saysIt(`A ${apart} to read`, 'resume')).toEqual([apart]);
    expect(saysIt('C++, C and Node.js', 'C++')).toEqual(['C++']);
    expect(saysIt('C++, C and Node.js', 'node.js')).toEqual(['Node.js']);
  });

  it('finds none in part of a word, in half a term, or across a comma or a dash', () => {
    expect(saysIt('JavaScript', 'Java')).toEqual([]);
    expect(saysIt('Route work', 'route planning')).toEqual([]);
    expect(saysIt('A route, planning and a route – planning', 'route planning')).toEqual([]);
  });

  it('takes terms one after another, as a sentence lists them', () => {
    const words = 'Design systems and design, which it asks for.';
    expect(inTurn(words, ['design systems', 'design']).map(({ from }) => from)).toEqual([0, 19]);
  });
});

describe('a posting’s marks', () => {
  it('marks what fits and what the profile doesn’t show, in the posting’s order', () => {
    expect(
      marked(
        [
          part(
            'What you bring',
            '5 years or more planning timetables',
            'Prototyping on the quay',
            'A master’s degree and fluent Norwegian',
          ),
        ],
        {
          fits: [
            { kind: 'title', title: 'Fleet Planner', from: 'role' },
            { kind: 'terms', terms: ['Prototyping'] },
            { kind: 'years', have: 8, asked: 5 },
          ],
          gaps: [
            { kind: 'degree', asked: 'master' },
            { kind: 'language', language: 'Norwegian' },
          ],
          words: ['planning timetables', 'quay'],
        },
      ),
    ).toEqual([
      ['5 years', true, '0.0'],
      ['planning timetables', false, '0.0'],
      ['Prototyping', true, '0.1'],
      ['quay', false, '0.1'],
      ['master’s degree', false, '0.2'],
      ['Norwegian', false, '0.2'],
    ]);
  });

  it('marks each once, where the posting asks for it, else where it first says it', () => {
    expect(
      marked(
        [
          part('About the job', 'Tidal modelling, day and night', 'Sonar, and more sonar'),
          part('What you bring', 'Tidal modelling', 'More tidal modelling'),
        ],
        { fits: [{ kind: 'terms', terms: ['Tidal modelling', 'Sonar'] }] },
      ),
    ).toEqual([
      ['Sonar', true, '0.1'],
      ['Tidal modelling', true, '1.0'],
    ]);
  });

  it('marks the years it asks for, not fewer it says elsewhere or would only like', () => {
    expect(
      marked(
        [
          part('About the job', 'We’ve sailed for 5 years'),
          part(
            'What you bring',
            '2 years on a quay',
            'Ideally 5 years at sea',
            'Five years as a pilot',
          ),
        ],
        { gaps: [{ kind: 'years', asked: 5 }] },
      ),
    ).toEqual([['Five years', false, '1.2']]);
  });

  it('marks a language where the line needs it, whatever else it would only like', () => {
    const line = 'Fluent Norwegian and English. Danish is a plus';
    const gaps = [
      { kind: 'language', language: 'Norwegian' },
      { kind: 'language', language: 'Danish' },
    ] as const;
    expect(marked([part('What you bring', line)], { gaps })).toEqual([['Norwegian', false, '0.0']]);
  });

  it('never marks one thing over another: the next place it’s said, or none', () => {
    expect(
      marked([part('What you bring', 'Design systems', 'Design reviews')], {
        fits: [{ kind: 'terms', terms: ['Design systems'] }],
        words: ['design', 'systems'],
      }),
    ).toEqual([
      ['Design systems', true, '0.0'],
      ['Design', false, '0.1'],
    ]);
  });

  it('marks nothing in what the fit doesn’t read: the company, its benefits, its notices', () => {
    expect(
      marked(
        [
          part('About us', 'Sonar since 1990'),
          part('What you bring', 'We are an equal opportunity employer.', 'Sonar'),
        ],
        { fits: [{ kind: 'terms', terms: ['Sonar'] }] },
      ),
    ).toEqual([]);
  });
});
