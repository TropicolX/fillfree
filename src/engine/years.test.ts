import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { Profile } from '../profiles/profile';
import {
  asksYesOrNo,
  monthsWith,
  thresholdAsked,
  yearsAnswer,
  yearsAsked,
  yearsWith,
} from './years';

/* Years of experience, from a made-up deck officer's resume (SPEC 4.14: never overstate). */

const NOW = new Date(Date.UTC(2026, 11, 3));

const job = (id: string, more: Record<string, unknown>) => ({
  id,
  company: 'Harbour Ferries',
  title: 'Deck officer',
  start: '2019',
  end: '2021',
  ...more,
});

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  experience: [
    job('j1', {
      start: '2016-01',
      end: '2018-01',
      title: 'Deckhand',
      highlights: ['Kept the logbook'],
    }),
    job('j2', {
      start: '2024-12',
      end: null,
      current: true,
      highlights: ['Plotted every crossing on the radar'],
    }),
    job('j3', { start: '2025-06', end: '2025-12', title: 'Relief pilot, radar watch' }),
  ],
  skills: [{ id: 's1', name: 'Sonar' }],
});

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const field = (kind: Field['kind'], options: string[] = []): Field => ({
  id: 'f1',
  kind,
  label: '',
  group: '',
  hint: '',
  value: '',
  options: options.map(choice),
  required: true,
  locked: false,
  limits: {},
});

describe('a years question', () => {
  it('names the skill it asks about, or all their work where it says so, or nothing it can’t tell', () => {
    const skill = (named: string) => ({ of: 'skill', skill: named });
    expect(yearsAsked('How many years of experience do you have with Radar?')).toEqual(
      skill('Radar'),
    );
    expect(yearsAsked('Do you have 3+ years of experience in radar navigation?')).toEqual(
      skill('radar navigation'),
    );
    expect(yearsAsked('How many years of radar experience do you have?')).toEqual(skill('radar'));
    expect(yearsAsked('How many years have you worked with sonar?')).toEqual(skill('sonar'));
    expect(yearsAsked('How many years of Python do you have?')).toEqual(skill('Python'));
    expect(yearsAsked('How many years of professional experience do you have?')).toEqual({
      of: 'all-work',
    });
    expect(yearsAsked('How many years of experience do you have?')).toEqual({ of: 'all-work' });
    // A qualifier before a skill qualifies the skill; alone, it's all their work.
    expect(
      yearsAsked('How many years of professional harbour piloting experience do you have?'),
    ).toEqual(skill('harbour piloting'));
    // Not read: no answer, rather than all their work.
    expect(yearsAsked('How long have you been sailing?')).toBeUndefined();
  });

  it('reads years in the kind of role applied for, and relevant years as those', () => {
    for (const question of [
      'How many years of experience do you have in this type of role?',
      'How many years of experience do you have in this role?',
      'Years of experience in a similar position',
      'Years of experience in roles like this',
      'How many years of experience do you have in the role?',
      'How many years of experience do you have in this line of work?',
      'How many years of relevant experience do you have?',
      'How many years of relevant work experience do you have?',
    ]) {
      expect(yearsAsked(question), question).toEqual({ of: 'role' });
    }
    expect(
      yearsAsked(
        'How many years of experience do you have in this type of role (excluding internships)?',
      ),
    ).toEqual({ of: 'role', withoutInternships: true });
    // A role of some kind is a skill, as any words are, and work alone is all their work.
    expect(yearsAsked('How many years of experience do you have in a leadership role?')).toEqual({
      of: 'skill',
      skill: 'a leadership role',
    });
    expect(yearsAsked('How many years of work experience do you have?')).toEqual({
      of: 'all-work',
    });
  });

  it('leaves industry experience to them, as the resume doesn’t say a company’s industry', () => {
    expect(yearsAsked('Years of industry experience')).toBeUndefined();
    expect(yearsAsked('How many years of experience do you have in the industry?')).toBeUndefined();
    expect(yearsAsked('Years of relevant industry experience')).toBeUndefined();
    // All their work where every word before it says so; a skill, however it's qualified.
    expect(yearsAsked('How many years of total professional experience do you have?')).toEqual({
      of: 'all-work',
    });
    expect(yearsAsked('How many years of relevant radar experience do you have?')).toEqual({
      of: 'skill',
      skill: 'radar',
    });
  });

  it('reads all their work only where nothing after it narrows it', () => {
    const allWork = { of: 'all-work' };
    expect(yearsAsked('How many years of work experience do you have at sea?')).toBeUndefined();
    expect(yearsAsked('Years of professional experience on tankers')).toBeUndefined();
    expect(yearsAsked('How many years of experience do you have in total?')).toEqual(allWork);
    expect(yearsAsked('Years of full-time work experience:')).toEqual(allWork);
    expect(yearsAsked('Years of professional experience (required)')).toEqual(allWork);
  });

  it('says where a question leaves their internships out', () => {
    expect(
      yearsAsked('How many years of professional experience do you have (excluding internships)?'),
    ).toEqual({ of: 'all-work', withoutInternships: true });
    expect(yearsAsked('Years of experience, not including internships')).toEqual({
      of: 'all-work',
      withoutInternships: true,
    });
    expect(yearsAsked('Years of experience with radar (internships don’t count)')).toEqual({
      of: 'skill',
      skill: 'radar',
      withoutInternships: true,
    });
    expect(yearsAsked('Years of professional experience')).toEqual({ of: 'all-work' });
  });

  it('reads the skill past a colon or a mark after the question', () => {
    expect(yearsAsked('Years of experience with radar:')).toEqual({ of: 'skill', skill: 'radar' });
    expect(yearsAsked('How many years of experience do you have with radar *')).toEqual({
      of: 'skill',
      skill: 'radar',
    });
    expect(yearsAsked('Years of professional experience:')).toEqual({ of: 'all-work' });
  });

  it('knows a question asked for a yes or no from one asking how many', () => {
    expect(asksYesOrNo('Do you have 3+ years of experience with radar?')).toBe(true);
    expect(asksYesOrNo('Have you worked with sonar for at least 2 years?')).toBe(true);
    expect(asksYesOrNo('I have 3+ years of experience with radar')).toBe(true);
    expect(asksYesOrNo('How many years of radar experience do you have? 3 or more years.')).toBe(
      false,
    );
  });

  it('says how many years it asks for at least, where it says', () => {
    expect(thresholdAsked('Do you have 3+ years of experience with radar?')).toBe(3);
    expect(thresholdAsked('We need at least 5 years of it.')).toBe(5);
    expect(thresholdAsked('2 or more years with sonar?')).toBe(2);
    expect(thresholdAsked('How many years of radar experience do you have?')).toBeUndefined();
  });
});

describe('the years their resume gives', () => {
  it('spans the jobs that name the skill, counting an overlap once, to now for the job they’re in', () => {
    // Since December 2024, and the relief job inside it: two whole years by December 2026.
    expect(yearsWith(profile, { of: 'skill', skill: 'radar' }, NOW)).toBe(2);
    // All their work: 2016 to 2018, then December 2024 on.
    expect(yearsWith(profile, { of: 'all-work' }, NOW)).toBe(4);
  });

  /** Six months under the first title, then three years as a deckhand. */
  const workedAs = (title: string) =>
    Profile.parse({
      id: 'p2',
      createdAt: 1,
      updatedAt: 1,
      name: 'Harbour work',
      experience: [
        job('j1', { title, start: '2019-06', end: '2019-12' }),
        job('j2', { start: '2020-01', end: '2023-01' }),
      ],
    });

  it.each([
    'Operations Intern',
    'Internship, ferry scheduling',
    'Co-op student',
    'Summer Analyst',
    'Industrial Placement',
    'Placement student, fleet planning',
    'Year in Industry',
  ])('leaves out %s where the question leaves internships out, and only then', (title) => {
    expect(monthsWith(workedAs(title), { of: 'all-work' }, NOW)).toBe(42);
    expect(monthsWith(workedAs(title), { of: 'all-work', withoutInternships: true }, NOW)).toBe(36);
  });

  it('spans only the jobs named like the role, where it asks about the kind of role', () => {
    // The one they're in since December 2024, with the relief job inside it: two whole years.
    expect(monthsWith(profile, { of: 'role' }, NOW, ['j2', 'j3'])).toBe(24);
    // The deckhand's two years alone.
    expect(monthsWith(profile, { of: 'role' }, NOW, ['j1'])).toBe(24);
    expect(monthsWith(profile, { of: 'role' }, NOW, ['j1', 'j2'])).toBe(48);
    // None named, or none the resume has: no years, never none.
    expect(monthsWith(profile, { of: 'role' }, NOW)).toBeUndefined();
    expect(monthsWith(profile, { of: 'role' }, NOW, ['j7'])).toBeUndefined();
    // Named jobs count only for the kind of role.
    expect(monthsWith(profile, { of: 'skill', skill: 'radar' }, NOW, ['j1'])).toBe(24);
  });

  it('leaves out an internship named like the role where the question leaves internships out', () => {
    const named = ['j1', 'j2'];
    expect(monthsWith(workedAs('Deck intern'), { of: 'role' }, NOW, named)).toBe(42);
    expect(
      monthsWith(workedAs('Deck intern'), { of: 'role', withoutInternships: true }, NOW, named),
    ).toBe(36);
  });

  it.each(['Internal Auditor', 'Placement Officer', 'Summer schedules lead'])(
    'counts %s, which isn’t an internship',
    (title) => {
      expect(monthsWith(workedAs(title), { of: 'all-work', withoutInternships: true }, NOW)).toBe(
        42,
      );
    },
  );

  it('counts a year with no month as the fewest months it could be', () => {
    // 2019 to 2021 could be December 2019 to January 2021: one whole year, not two.
    const yearsOnly = Profile.parse({
      ...profile,
      experience: [job('j9', { start: '2019', end: '2021', highlights: ['Radar watch'] })],
    });

    expect(yearsWith(yearsOnly, { of: 'skill', skill: 'radar' }, NOW)).toBe(1);
  });

  it('never counts a job for words that only look like the skill', () => {
    // Three whole years, wherever the one job names the skill.
    const years = (highlights: string[], skill: string) =>
      yearsWith(
        Profile.parse({
          ...profile,
          experience: [job('j9', { start: '2020-01', end: '2023-01', highlights })],
        }),
        { of: 'skill', skill },
        NOW,
      );

    // A short name only as a name, however it's asked: "Up" isn't "up the mast".
    expect(years(['Sent the crew up the mast'], 'Up')).toBeUndefined();
    expect(years(['Sent the crew up the mast'], 'up')).toBeUndefined();
    // Nor a part of a longer name: "Q" isn't "Q#" or "Q&A".
    expect(years(['Wrote the Q# chart plotter', 'Ran the Q&A for new crew'], 'Q')).toBeUndefined();
    // A one-word name asked with a capital isn't the everyday word in lower case.
    expect(years(['Dropped anchor at dawn'], 'Anchor')).toBeUndefined();
    // Nor where a capital says nothing: before a hyphen, or starting a sentence.
    expect(years(['Up-rated the winch', 'Raised the Q-flag on arrival'], 'Up')).toBeUndefined();
    expect(years(['Raised the Q-flag on arrival'], 'Q')).toBeUndefined();
    expect(years(['Anchor chain renewed in dry dock'], 'Anchor')).toBeUndefined();
    expect(years(['Checked the chain. Anchor held all night'], 'Anchor')).toBeUndefined();
    // Each, where the job names it, a name with a capital inside it even starting a sentence.
    expect(years(['TideLog reports for every crossing'], 'TideLog')).toBe(3);
    expect(years(['Scripted the winch in Up'], 'Up')).toBe(3);
    expect(years(['Wrote the Q# chart plotter'], 'Q#')).toBe(3);
    expect(years(['Built the Anchor tide model'], 'Anchor')).toBe(3);
    expect(years(['Built the Anchor tide model'], 'anchor')).toBe(3);
  });

  it('gives none for a skill no job names, though the skills list has it', () => {
    expect(yearsWith(profile, { of: 'skill', skill: 'Sonar' }, NOW)).toBeUndefined();
    expect(yearsWith(undefined, { of: 'skill', skill: 'radar' }, NOW)).toBeUndefined();
  });
});

describe('the answer a field takes for their years', () => {
  it('never says yes to more years than they have, and leaves that to them', () => {
    expect(yearsAnswer(field('choice', ['Yes', 'No']), 30, 3)).toBeUndefined();
    expect(yearsAnswer(field('choice', ['Yes', 'No']), 48, 3)).toBe('Yes');
  });

  it('picks the choice whose range holds the months they have, in its own unit', () => {
    const ranges = ['Less than 1 year', '1-2 years', '3-5 years', '6+ years'];
    expect(yearsAnswer(field('select', ranges), 30)).toBe('1-2 years');
    expect(yearsAnswer(field('select', ranges), 8)).toBe('Less than 1 year');
    expect(yearsAnswer(field('select', ranges), 110)).toBe('6+ years');
    const months = ['Under 6 months', '6-12 months', '1-3 years', 'More than 3 years'];
    expect(yearsAnswer(field('select', months), 8)).toBe('6-12 months');
    expect(yearsAnswer(field('select', months), 4)).toBe('Under 6 months');
    expect(yearsAnswer(field('select', months), 24)).toBe('1-3 years');
    expect(yearsAnswer(field('select', months), 36)).toBe('1-3 years');
    expect(yearsAnswer(field('select', months), 48)).toBe('More than 3 years');
  });

  it('leaves a box to tick, or anything not taking words or a number, to them', () => {
    expect(yearsAnswer(field('checkbox'), 30, 3)).toBeUndefined();
    expect(yearsAnswer(field('switch'), 48, 3)).toBeUndefined();
  });

  it('says yes in a box to a yes or no they have the years for, and leaves the rest to them', () => {
    expect(yearsAnswer(field('text'), 30, 3, true)).toBeUndefined();
    expect(yearsAnswer(field('text'), 48, 3, true)).toBe('Yes');
    // No yes without the years asked for, nor in a box for a number.
    expect(yearsAnswer(field('text'), 48, undefined, true)).toBeUndefined();
    expect(yearsAnswer(field('number'), 48, 3, true)).toBeUndefined();
  });

  it('gives the whole years they have in a box, though the question asks for more', () => {
    expect(yearsAnswer(field('number'), 30, 3)).toBe('2');
    expect(yearsAnswer(field('text'), 30)).toBe('2');
  });
});
