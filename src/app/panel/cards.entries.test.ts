import { describe, expect, it } from 'vitest';
import { plan, type Answers } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { cardsFor, keptUnder } from './cards';

/*
 * A card for a part of a numbered job or school ("Start Date" in "Work Experience 1"): its answer
 * is about that entry, not the person now, so it's never kept for the next form, and nothing
 * kept is offered on it.
 */

let ids = 0;
const field = (label: string, group = ''): Field => ({
  id: `e${String((ids += 1))}`,
  kind: 'text',
  label,
  group,
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

const nobody: Answers = { profile: undefined, saved: [], workIn: null };

describe('a numbered job’s or school’s card and what’s kept', () => {
  it('keeps no answer given for one, though the form asks it nowhere else', () => {
    const steps = plan(
      [
        field('Start Date', 'Work Experience 1'),
        field('Location', 'Work Experience 1'),
        field('Field of Study', 'Education 1'),
        field('When can you start?'),
      ],
      nobody,
    );

    expect(steps.map((step) => keptUnder(step, steps))).toEqual([
      undefined,
      undefined,
      undefined,
      'When can you start?',
    ]);
  });

  it('offers nothing kept on one, and still offers it on the person’s own question', () => {
    const steps = plan([field('Start Date', 'Work Experience 1'), field('Start Date')], nobody);
    const kept = [{ question: 'Start Date', words: 'In two weeks' }];

    expect(cardsFor(steps, { kept }).map(({ question, last }) => [question, last])).toEqual([
      ['Start Date', undefined],
      ['Start Date', { words: 'In two weeks' }],
    ]);
  });
});
