import { describe, expect, it } from 'vitest';
import { changedWords, type Run } from './changed-words';

/** The runs as the view would mark them: [marked] in brackets. */
const shown = (runs: readonly Run[]) =>
  runs.map(({ words, marked }) => (marked ? `[${words}]` : words)).join('');

describe('the words a new line says differently', () => {
  it('marks only what’s new, a phrase as one mark', () => {
    expect(
      shown(
        changedWords(
          'Plan daily delivery routes for 40 drivers across three depots.',
          'Plan daily delivery routes for a fleet of 40 drivers across three depots.',
        ),
      ),
    ).toBe('Plan daily delivery routes for [a fleet of] 40 drivers across three depots.');
  });

  it('marks words where they’ve moved to, and each new word apart from the next', () => {
    expect(
      shown(
        changedWords(
          'Answered drivers’ calls on the night desk and re-sent loads when a ferry ran late.',
          'Re-sent loads when a ferry ran late, and answered drivers’ calls on the night desk.',
        ),
      ),
    ).toBe('Re-sent loads when a ferry ran late, [and answered drivers’ calls on the night desk.]');
    expect(
      shown(
        changedWords('Trained planners on software', 'Trained new planners on routing software'),
      ),
    ).toBe('Trained [new] planners on [routing] software');
  });

  it('leaves case, quotes, dashes and punctuation at a word’s ends unmarked', () => {
    expect(
      shown(
        changedWords("answered drivers' calls - nightly.", 'Answered drivers’ calls – nightly'),
      ),
    ).toBe('Answered drivers’ calls – nightly');
    // A dash on its own, between words they had, is no new word of theirs.
    expect(
      shown(changedWords('Cut late deliveries by a third', 'Cut late deliveries – by a third')),
    ).toBe('Cut late deliveries – by a third');
  });

  it('keeps one mark through a dash or an ampersand between two new words', () => {
    expect(
      shown(
        changedWords('Cut late deliveries', 'Cut late deliveries by a third – and fewer calls'),
      ),
    ).toBe('Cut late deliveries [by a third – and fewer calls]');
    expect(shown(changedWords('Planned depots', 'Planned routes – & rotas for depots'))).toBe(
      'Planned [routes – & rotas for] depots',
    );
    // Beside a word they already had, it stays out of the mark.
    expect(shown(changedWords('Planned routes', 'Planned weekly – routes'))).toBe(
      'Planned [weekly] – routes',
    );
  });

  it('gives back the new line exactly, its spacing as it is', () => {
    const now = '  Moved  the weekly rota\toff paper ';
    const runs = changedWords('Moved the weekly rota from paper to a spreadsheet', now);
    expect(runs.map(({ words }) => words).join('')).toBe(now);
    expect(shown(runs)).toBe('  Moved  the weekly rota\t[off] paper ');
  });

  it('marks a line that’s all new whole, and nothing in one that’s the same', () => {
    expect(changedWords('', 'Cut late deliveries by a third')).toEqual([
      { words: 'Cut late deliveries by a third', marked: true },
    ]);
    expect(changedWords('Cut late deliveries.', 'Cut late deliveries.')).toEqual([
      { words: 'Cut late deliveries.', marked: false },
    ]);
    expect(changedWords('Cut late deliveries.', '')).toEqual([]);
  });
});
