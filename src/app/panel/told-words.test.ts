import { describe, expect, it } from 'vitest';
import { sentDay, toldHeading, toldLine } from './told-words';

/* The words of "what you told them", around a made-up day. */

const NOW = new Date(2026, 11, 6, 12, 0);
const DEC_3 = new Date(2026, 11, 3, 9, 30).getTime();
const LAST_YEAR = new Date(2025, 2, 14, 9, 30).getTime();
const NBSP = ' ';
/** Days said as in a British English browser; the language is the browser's. */
const GB = 'en-GB';

describe('what you told them, in words', () => {
  it('says the day it was sent, with its year only from another year', () => {
    expect(sentDay(DEC_3, NOW, GB)).toBe(`3${NBSP}December`);
    expect(sentDay(LAST_YEAR, NOW, GB)).toBe(`14${NBSP}March${NBSP}2025`);
  });

  it('says the day in the browser’s language, as the dashboard does', () => {
    expect(sentDay(DEC_3, NOW, 'en-US')).toBe(`December${NBSP}3`);
    expect(sentDay(LAST_YEAR, NOW, 'en-US')).toBe(`March${NBSP}14,${NBSP}2025`);
    expect(toldLine('Harbour Ferries', [{ sentAt: DEC_3 }], NOW, undefined, 'en-US')).toBe(
      `You applied to Harbour Ferries on December${NBSP}3.`,
    );
  });

  it('says when they applied, once, twice or more', () => {
    expect(toldLine('Harbour Ferries', [{ sentAt: DEC_3 }], NOW, undefined, GB)).toBe(
      `You applied to Harbour Ferries on 3${NBSP}December.`,
    );
    expect(
      toldLine('Harbour Ferries', [{ sentAt: DEC_3 }, { sentAt: LAST_YEAR }], NOW, undefined, GB),
    ).toBe('You applied to Harbour Ferries twice before.');
    expect(
      toldLine(
        'Harbour Ferries',
        [{ sentAt: DEC_3 }, { sentAt: DEC_3 }, { sentAt: 1 }],
        NOW,
        undefined,
        GB,
      ),
    ).toBe('You applied to Harbour Ferries 3 times before.');
  });

  it('heads each application with its title and day', () => {
    expect(toldHeading({ title: 'Fleet Planner', sentAt: DEC_3 }, NOW, undefined, GB)).toBe(
      `Fleet Planner, 3${NBSP}December`,
    );
  });

  it('says which profile one went with, where it isn’t the one this form fills from', () => {
    const pilotage = { id: 'p2', name: 'Pilotage roles' };
    const design = { id: 'p3', name: 'Design lead' };
    const here = { sentAt: DEC_3, profile: { id: 'p1', name: 'Harbour operations' } };
    const there = { sentAt: DEC_3, profile: pilotage };
    expect(toldLine('Harbour Ferries', [there], NOW, 'p1', GB)).toBe(
      `You applied to Harbour Ferries on 3${NBSP}December, with your Pilotage roles profile.`,
    );
    expect(toldLine('Harbour Ferries', [there, { ...there, sentAt: 1 }], NOW, 'p1', GB)).toBe(
      'You applied to Harbour Ferries twice before, with your Pilotage roles profile.',
    );
    expect(
      toldLine('Harbour Ferries', [there, { sentAt: 1, profile: design }], NOW, 'p1', GB),
    ).toBe(
      'You applied to Harbour Ferries twice before, with your Pilotage roles and Design lead profiles.',
    );
    expect(toldLine('Harbour Ferries', [here, there], NOW, 'p1', GB)).toBe(
      'You applied to Harbour Ferries twice before, once with your Pilotage roles profile.',
    );
    expect(
      toldLine('Harbour Ferries', [here, there, { sentAt: 1, profile: design }], NOW, 'p1', GB),
    ).toBe('You applied to Harbour Ferries 3 times before, twice with other profiles.');
    expect(toldHeading({ title: 'Fleet Planner', ...there }, NOW, 'p1', GB)).toBe(
      `Fleet Planner, 3${NBSP}December, with your Pilotage roles profile`,
    );
  });

  it('names a profile renamed between two once, by the name the latest went with', () => {
    const latest = { sentAt: DEC_3, profile: { id: 'p2', name: 'Pilotage roles' } };
    const before = { sentAt: 1, profile: { id: 'p2', name: 'Pilotage' } };
    const here = { sentAt: 2, profile: { id: 'p1', name: 'Harbour operations' } };
    expect(toldLine('Harbour Ferries', [latest, before], NOW, 'p1', GB)).toBe(
      'You applied to Harbour Ferries twice before, with your Pilotage roles profile.',
    );
    expect(toldLine('Harbour Ferries', [latest, here, before], NOW, 'p1', GB)).toBe(
      'You applied to Harbour Ferries 3 times before, twice with your Pilotage roles profile.',
    );
  });

  it('names no profile where it went with this one, or either isn’t known', () => {
    const there = { sentAt: DEC_3, profile: { id: 'p2', name: 'Pilotage roles' } };
    const plain = `You applied to Harbour Ferries on 3${NBSP}December.`;
    expect(toldLine('Harbour Ferries', [there], NOW, 'p2', GB)).toBe(plain);
    expect(toldLine('Harbour Ferries', [there], NOW, undefined, GB)).toBe(plain);
    expect(toldLine('Harbour Ferries', [{ sentAt: DEC_3 }], NOW, 'p1', GB)).toBe(plain);
    expect(toldHeading({ title: 'Fleet Planner', ...there }, NOW, 'p2', GB)).toBe(
      `Fleet Planner, 3${NBSP}December`,
    );
  });
});
