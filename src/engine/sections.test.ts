import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import type { Topic } from './classify';
import type { Step } from './plan';
import { sectionOf, sectionsOf } from './sections';

/** A planned field: its topic, and who answers it ('nobody' once it holds something). */
const step = (topic: Topic, by: 'code' | 'person' | 'model' | 'nobody'): Step => {
  const field = { id: topic, kind: 'text', label: topic } as Field;
  if (by === 'code') {
    return { field, topic, by, from: 'profile', fit: { kind: 'text', text: 'x', sure: true } };
  }
  if (by === 'person') return { field, topic, by, why: 'missing' };
  if (by === 'nobody') return { field, topic, by, why: 'filled' };
  return { field, topic, by };
};

const states = (steps: Step[], phase: Parameters<typeof sectionsOf>[1], asking?: Topic) =>
  sectionsOf(steps, phase, asking).map(({ label, state }) => `${label}: ${state}`);

describe('the side panel’s sections', () => {
  it('puts each field in its section by topic, and anything else among the questions', () => {
    expect(sectionOf('linkedin')).toBe('Contact details');
    expect(sectionOf('location')).toBe('Contact details');
    expect(sectionOf('current-title')).toBe('Experience');
    expect(sectionOf('resume')).toBe('Documents');
    expect(sectionOf('visa-sponsorship')).toBe('Questions');
    expect(sectionOf('unknown')).toBe('Questions');
  });

  it('names only the sections the form has, in order, none current before the run', () => {
    const form = [
      step('visa-sponsorship', 'person'),
      step('first-name', 'code'),
      step('current-company', 'code'),
    ];
    expect(states(form, 'ready')).toEqual([
      'Contact details: upcoming',
      'Experience: upcoming',
      'Questions: upcoming',
    ]);
  });

  it('while filling, checks off what’s full, and the first section code still fills is current', () => {
    const form = [
      step('first-name', 'nobody'),
      step('email', 'nobody'),
      step('current-company', 'code'),
      step('question', 'model'),
    ];
    expect(states(form, 'filling')).toEqual([
      'Contact details: done',
      'Experience: current',
      'Questions: upcoming',
    ]);
  });

  it('while filling, the section of the field in hand is current where it’s known', () => {
    const steps = [step('first-name', 'code'), step('resume', 'person'), step('unknown', 'model')];
    expect(states(steps, 'filling', 'unknown')).toEqual([
      'Contact details: upcoming',
      'Documents: upcoming',
      'Questions: current',
    ]);
  });

  it('once a run has done all it can, the first section with a field the form needs is current, and none where only optional ones are left', () => {
    const needed = (each: Step): Step => ({ ...each, field: { ...each.field, required: true } });
    const form = [
      step('first-name', 'nobody'),
      step('cover-letter', 'person'),
      needed(step('visa-sponsorship', 'person')),
      step('question', 'model'),
    ];
    expect(states(form, 'finished')).toEqual([
      'Contact details: done',
      'Documents: upcoming',
      'Questions: current',
    ]);
    // Only optional ones left: the form is ready to send, and nothing is marked as the next.
    expect(
      states(
        form.map((each) => ({ ...each, field: { ...each.field, required: false } })),
        'finished',
      ),
    ).toEqual(['Contact details: done', 'Documents: upcoming', 'Questions: upcoming']);
  });

  it('with a card asking, the section of its field is current, not the first with anything left', () => {
    const form = [
      step('first-name', 'nobody'),
      step('cover-letter', 'person'),
      step('visa-sponsorship', 'person'),
    ];
    expect(states(form, 'finished', 'visa-sponsorship')).toEqual([
      'Contact details: done',
      'Documents: upcoming',
      'Questions: current',
    ]);
    // Where nothing was filled, the card asks all the same.
    expect(states(form, 'ready', 'visa-sponsorship')).toEqual([
      'Contact details: done',
      'Documents: upcoming',
      'Questions: current',
    ]);
  });

  it('changing an answer already given, its section is current though nothing in it is left', () => {
    const form = [step('first-name', 'nobody'), step('visa-sponsorship', 'nobody')];
    expect(states(form, 'finished', 'visa-sponsorship')).toEqual([
      'Contact details: done',
      'Questions: current',
    ]);
  });

  it('says each section’s fields as shares: done, and what a run will fill of the rest', () => {
    const form = [
      step('first-name', 'nobody'),
      step('email', 'code'),
      step('phone', 'code'),
      step('location', 'person'),
      step('cover-letter', 'person'),
      step('question', 'model'),
    ];
    const shares = (fills?: ReadonlySet<string>) =>
      sectionsOf(form, 'ready', undefined, fills).map(
        ({ label, done, ready }) => `${label}: ${String(done)} ${String(ready)}`,
      );
    expect(shares(new Set(['email', 'phone']))).toEqual([
      'Contact details: 0.25 0.5',
      'Documents: 0 0',
      'Questions: 0 0',
    ]);
    // A field that's done isn't ready as well.
    expect(shares(new Set(['first-name', 'email']))[0]).toBe('Contact details: 0.25 0.25');
    // With nothing to fill, only what's done.
    expect(shares()[0]).toBe('Contact details: 0.25 0');
  });

  it('counts the fields left that no run will fill, the person’s, and their share', () => {
    const form = [
      step('first-name', 'nobody'),
      step('email', 'code'),
      step('phone', 'code'),
      step('location', 'person'),
      step('question', 'model'),
    ];
    const theirs = (fills?: ReadonlySet<string>) =>
      sectionsOf(form, 'ready', undefined, fills).map(
        ({ label, theirs: count, theirsShare }) =>
          `${label}: ${String(count)} ${String(theirsShare)}`,
      );
    // Before a run, what it won't fill is theirs: here the location, and the question.
    expect(theirs(new Set(['email', 'phone']))).toEqual([
      'Contact details: 1 0.25',
      'Questions: 1 1',
    ]);
    // With nothing to fill, everything left is theirs, and nothing done is.
    expect(theirs()[0]).toBe('Contact details: 3 0.75');
  });

  it('counts what’s still to do in each section', () => {
    const form = [
      step('first-name', 'nobody'),
      step('email', 'code'),
      step('location', 'person'),
      step('cover-letter', 'person'),
      step('question', 'nobody'),
    ];
    expect(
      sectionsOf(form, 'finished').map(({ label, left }) => `${label}: ${String(left)}`),
    ).toEqual(['Contact details: 2', 'Documents: 1', 'Questions: 0']);
  });

  it('counts, of what’s still to do, what the form marks as required', () => {
    const needed = (one: Step): Step => ({ ...one, field: { ...one.field, required: true } });
    const form = [
      needed(step('first-name', 'nobody')),
      needed(step('email', 'person')),
      step('location', 'person'),
      step('cover-letter', 'person'),
      step('question', 'nobody'),
    ];
    expect(
      sectionsOf(form, 'finished').map(
        ({ label, left, needed: of }) => `${label}: ${String(left)}, ${String(of)}`,
      ),
    ).toEqual(['Contact details: 2, 1', 'Documents: 1, 0', 'Questions: 0, 0']);
  });

  it('stopped part way, the section it stopped in is current, whatever the form needs', () => {
    const form = [step('first-name', 'nobody'), step('email', 'code'), step('question', 'model')];
    expect(states(form, 'stopped')).toEqual(['Contact details: current', 'Questions: upcoming']);
    // The agent stopped with only an answer of its own left, optional: still where it stopped.
    expect(states([step('first-name', 'nobody'), step('question', 'model')], 'stopped')).toEqual([
      'Contact details: done',
      'Questions: current',
    ]);
  });
});
