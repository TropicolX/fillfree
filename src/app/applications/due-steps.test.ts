import { describe, expect, it } from 'vitest';
import { cardOf, type Card } from './board';
import { applicationWords, dueAcross } from './due-steps';
import type { ApplicationRecord } from '../../tracker/record';

/* The next steps due across applications, as the Applications page lists them. */

const record = (id: string, over: Partial<ApplicationRecord>): ApplicationRecord => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  title: 'Fleet Planner',
  stage: 'applied',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
  ...over,
});

const cards: Card[] = [
  cardOf(
    record('a', {
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      steps: [
        { id: 's1', words: 'Post the signed form', due: '2026-12-18', at: 3 },
        { id: 's2', words: 'Ask about the rota', at: 4 },
        { id: 's3', words: 'Book the medical', due: '2026-12-10', at: 5, doneAt: 6 },
      ],
    }),
  ),
  cardOf(
    record('b', {
      title: 'Deck Officer',
      steps: [
        { id: 's4', words: 'Call the recruiter back', due: '2026-12-16', at: 2 },
        { id: 's5', words: 'Write to the captain', due: '2026-12-18', at: 1 },
      ],
    }),
  ),
];

describe('the next steps due across applications', () => {
  it('is each step not done with a day, soonest first, the first added first on a day', () => {
    expect(dueAcross(cards).map(({ step, application }) => [step.id, application.id])).toEqual([
      ['s4', 'b'],
      ['s5', 'b'],
      ['s1', 'a'],
    ]);
  });

  it('names the application each is for by its title and company, or its title alone', () => {
    expect(dueAcross(cards).map(({ application }) => applicationWords(application))).toEqual([
      'Deck Officer',
      'Deck Officer',
      'Harbour Pilot\u00a0· Practice Studio',
    ]);
  });

  it('is nothing where no step has a day, or each is done', () => {
    expect(dueAcross([])).toEqual([]);
    expect(
      dueAcross([
        cardOf(
          record('c', {
            steps: [
              { id: 's6', words: 'Ask about the rota', at: 1 },
              { id: 's7', words: 'Book the medical', due: '2026-12-10', at: 2, doneAt: 3 },
            ],
          }),
        ),
      ]),
    ).toEqual([]);
  });
});
