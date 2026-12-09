import { describe, expect, it } from 'vitest';
import { clausesOf, heardIn } from './clauses';

/* Chips from a made-up deck officer's stories, heard in code with no AI. */

describe('a story’s clauses, as chips', () => {
  it('are their own words, cut where they paused, each without its joining word', () => {
    expect(
      clausesOf(
        'Two of the crew left in launch week, so I ran the handover, and we sailed on time.',
      ),
    ).toEqual(['Two of the crew left in launch week', 'I ran the handover', 'we sailed on time']);
    expect(
      clausesOf('The radar went down; I steered by the chart.\nWe docked 40,000 tonnes late'),
    ).toEqual(['The radar went down', 'I steered by the chart', 'We docked 40,000 tonnes late']);
    // "and then" comes off whole, not just its "and".
    expect(clausesOf('The fog lifted, and then we sailed on time.')).toEqual([
      'The fog lifted',
      'we sailed on time',
    ]);
  });

  it('are none that say too little, or too much to be a fact', () => {
    expect(clausesOf('Fog. Bad, honestly.')).toEqual([]);
    const long =
      'I walked every new deckhand through the radar, the plotter, the winches and the pumps over the winter';
    expect(clausesOf(long.replaceAll(',', ''))).toEqual([]);
  });

  it('are each once, and six at most', () => {
    expect(clausesOf('I ran the handover. i ran the handover!')).toEqual(['I ran the handover']);
    const many = Array.from({ length: 8 }, (_, at) => `I ran drill ${String(at + 1)}`).join('. ');
    expect(clausesOf(many)).toHaveLength(6);
  });

  it('are none for nothing told', () => {
    expect(clausesOf('')).toEqual([]);
    expect(clausesOf('   ')).toEqual([]);
  });
});

describe('what fillfree hears in a story told on the Stories page', () => {
  const told = 'Two of the crew left in launch week, so I ran the handover.';

  it('is what their AI heard, where it heard any', async () => {
    expect(await heardIn(told, () => Promise.resolve(['two of the crew left']))).toEqual([
      'two of the crew left',
    ]);
  });

  it('is the story’s own clauses with no AI, or where their AI heard none or failed', async () => {
    const clauses = ['Two of the crew left in launch week', 'I ran the handover'];
    expect(await heardIn(told)).toEqual(clauses);
    expect(await heardIn(told, () => Promise.resolve([]))).toEqual(clauses);
    expect(await heardIn(told, () => Promise.reject(new Error('The AI is out')))).toEqual(clauses);
  });
});
