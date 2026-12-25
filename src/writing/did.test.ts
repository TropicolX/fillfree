import { describe, expect, it } from 'vitest';
import { didIn } from './did';

describe('what someone did, as it follows "I"', () => {
  it.each([
    ['Cut drop-off in checkout by 18%', 'cut drop-off in checkout by 18%'],
    ['led 4 people', 'led 4 people'],
    ['Redesigned the booking form', 'redesigned the booking form'],
    ['Successfully moved 40 people', 'successfully moved 40 people'],
    ['I mentored two juniors on the night watch', 'mentored two juniors on the night watch'],
    ['Co-founded the river trust', 'co-founded the river trust'],
    ['Hired four engineers', 'hired four engineers'],
    ['Trained 12 crew', 'trained 12 crew'],
  ])('takes "%s"', (line, said) => {
    expect(didIn(line)).toBe(said);
  });

  it.each([
    'Responsible for the rota',
    'two engines down',
    'Plan delivery routes for 40 drivers',
    'Leading a team of six',
    'Experienced deck officer',
    'Promoted to senior in a year',
    'Hired to run the night desk',
    'Trained in first aid',
    'Tasked with the rota',
    'Need for speed',
    'Led',
    '',
  ])('leaves "%s", which can’t be said so', (line) => {
    expect(didIn(line)).toBeUndefined();
  });
});
