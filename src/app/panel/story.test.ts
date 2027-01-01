import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { stepCount, stepsFor, storyFields, tappedFields, wheresFrom } from './story';

const job = (id: string, company: string, more: Record<string, unknown> = {}) => ({
  id,
  company,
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
    job('j1', 'Gullrock Ferries', { start: '2016', end: '2018' }),
    job('j2', 'Harbour Ferries', { start: '2021', end: null, current: true }),
    job('j3', 'Gullrock Ferries', { start: '2019', end: '2021' }),
  ],
});

describe('where a story could have happened', () => {
  it('offers each company once, the job they’re in first, then the places that aren’t a job', () => {
    expect(wheresFrom(profile).choices.map(({ words }) => words)).toEqual([
      'Harbour Ferries',
      'Gullrock Ferries',
      'School',
      'Volunteering',
      'A side project',
      'Outside work',
    ]);
  });

  it('turns a pick into where the story was', () => {
    const { whereOf } = wheresFrom(profile);
    expect(whereOf('job:Harbour Ferries')).toEqual({ kind: 'job', name: 'Harbour Ferries' });
    expect(whereOf('project')).toEqual({ kind: 'project', name: 'A side project' });
    expect(whereOf('nowhere')).toBeUndefined();
  });

  it('is taken to be at the latest job, or at school where there’s none', () => {
    expect(wheresFrom(profile)).toMatchObject({
      first: 'job:Harbour Ferries',
      firstWords: 'Deck officer at Harbour Ferries',
    });
    const student = Profile.parse({
      ...profile,
      experience: [],
      education: [{ id: 's1', institution: 'Harbour College' }],
    });
    const { first, firstWords, whereOf } = wheresFrom(student);
    expect(firstWords).toBe('school');
    expect(whereOf(first ?? '')).toEqual({ kind: 'school', name: 'School' });
    expect(wheresFrom(Profile.parse({ ...profile, experience: [] })).first).toBeUndefined();
    // A job with no title is its company alone, and one with no company isn't a place to name.
    const untitled = Profile.parse({
      ...profile,
      experience: [
        { ...job('j1', '', { start: '2021', end: null, current: true }) },
        { ...job('j2', 'Kelp Ferries', { start: '2019', end: '2021' }), title: '' },
      ],
    });
    expect(wheresFrom(untitled)).toMatchObject({
      first: 'job:Kelp Ferries',
      firstWords: 'Kelp Ferries',
    });
  });

  it('offers only the places that aren’t a job where there’s no resume', () => {
    expect(wheresFrom(undefined).choices).toHaveLength(4);
  });
});

describe('the story card’s count of its steps', () => {
  it('counts the steps the card has: the check only with an AI to hear the story', () => {
    expect(stepCount('where')).toBe('Step 2 of 5');
    expect(stepCount('check', stepsFor(true))).toBe('Step 6 of 6');
    expect(stepsFor(false)).not.toContain('check');
  });

  it('gives each question the gaps ask a step of its own, the last of them the last', () => {
    expect(stepCount('tell')).toBe('Step 3 of 5');
    expect(stepCount('gaps', stepsFor(false), 2)).toBe('Step 4 of 5');
    expect(stepCount('gaps', stepsFor(false), 1)).toBe('Step 5 of 5');
    expect(stepCount('gaps', stepsFor(true), 1)).toBe('Step 5 of 6');
  });
});

describe('what a told story keeps', () => {
  it('keeps their words with their part after them, where it was, the ending, their figure and the question’s kind', () => {
    expect(
      storyFields(
        {
          spark: 'A plan you pushed back on',
          where: { kind: 'volunteering', name: 'Volunteering' },
          words: 'The ferry rota left the harbour short in the busy season',
          part: 'I swapped the shifts round',
          ending: 'Shipped on time',
          figure: '3 weeks',
        },
        'Tell us about a time you disagreed with a teammate.',
      ),
    ).toEqual({
      label: 'The ferry rota left the harbour short in the busy season',
      words:
        'The ferry rota left the harbour short in the busy season. I swapped the shifts round.',
      where: { kind: 'volunteering', name: 'Volunteering' },
      taps: ['Shipped on time'],
      facts: [{ id: 'figure', text: '3 weeks', confirmed: true }],
      questionKinds: ['a-time-when', 'disagreement'],
    });
  });

  it('keeps their words as they are where nothing joins them, and only what was given', () => {
    expect(storyFields({ words: 'We sailed late, but every crossing ran' })).toEqual({
      label: 'We sailed late',
      words: 'We sailed late, but every crossing ran',
      where: null,
      taps: [],
      facts: [],
      questionKinds: ['a-time-when'],
    });
    expect(storyFields({ words: 'The rota was short!', part: 'I rewrote it.' }).words).toBe(
      'The rota was short! I rewrote it.',
    );
    expect(storyFields({ words: 'The rota was short ', part: 'I rewrote it\n' }).words).toBe(
      'The rota was short. I rewrote it.',
    );
    expect(storyFields({ words: 'the rota was short', part: 'so we rewrote it' }).words).toBe(
      'The rota was short. So we rewrote it.',
    );
    expect(storyFields({ spark: 'Someone who wanted something else' })).toMatchObject({
      label: 'Someone who wanted something else',
      words: '',
    });
  });

  it('is on its question’s theme, and on each theme that offers the spark picked', () => {
    expect(
      storyFields(
        {
          spark: 'Someone was stuck and you stepped in',
          words: 'The rota was short, so I ran it.',
        },
        'Tell us about a time you took the lead on a project.',
      ).questionKinds,
    ).toEqual(['a-time-when', 'lead', 'helping']);
    expect(
      storyFields(
        { words: 'The rota was short, so I ran it.' },
        'Tell us about a time you took the lead on a project.',
      ).questionKinds,
    ).toEqual(['a-time-when', 'lead']);
  });

  it('is named by what happened: the first fact heard, else the first clause, else the spark', () => {
    const spark = 'A plan you pushed back on';
    expect(
      storyFields({
        spark,
        words: 'The rota was short, so I rewrote it.',
        facts: ['rewrote the rota'],
      }).label,
    ).toBe('rewrote the rota');
    expect(storyFields({ spark, words: 'The rota was short, so I rewrote it.' }).label).toBe(
      'The rota was short',
    );
    // Before it's told, and where what's told is too short to be a clause.
    expect(storyFields({ spark }).label).toBe(spark);
    expect(storyFields({ spark, words: 'Rota fixed.' }).label).toBe(spark);
  });

  it('is named by their own words where there’s no spark and no clause to name it', () => {
    // "Something else" leaves no spark. Too short to be a clause:
    expect(storyFields({ words: 'Rota fixed.' }).label).toBe('Rota fixed.');
    // One run of words too long to be a clause, cut at a word to a label's length (120):
    const run = Array.from({ length: 30 }, () => 'rewrote').join(' ');
    expect(storyFields({ words: `${run}.` }).label).toBe(
      `${Array.from({ length: 14 }, () => 'rewrote').join(' ')}…`,
    );
  });

  it('keeps the facts they kept on the check as confirmed, before their figure', () => {
    expect(
      storyFields({ words: 'The rota was short.', facts: [' led 4 people ', ''], figure: '12%' })
        .facts,
    ).toEqual([
      { id: 'heard-1', text: 'led 4 people', confirmed: true },
      { id: 'figure', text: '12%', confirmed: true },
    ]);
  });

  it('leaves out what was given empty, so the bank never refuses the story', () => {
    expect(
      storyFields({
        spark: ' ',
        words: 'The rota was short.',
        part: '  ',
        ending: '',
        figure: ' ',
      }),
    ).toEqual({
      label: 'The rota was short',
      words: 'The rota was short.',
      where: null,
      taps: [],
      facts: [],
      questionKinds: ['a-time-when'],
    });
  });
});

describe('what a story told by tapping keeps', () => {
  const steps = {
    started: { words: 'The ramp was iced over and the ferry was due', by: 'tap' as const },
    did: { words: 'I asked Femi to salt it, as Bo Lind was away', by: 'them' as const },
    ended: null,
  };

  it('is its steps as one telling and apart, named by the first, on its question’s theme', () => {
    const where = { kind: 'job' as const, name: 'Kelp Ferries' };
    const question = 'Tell us about a time you disagreed with a teammate.';
    expect(tappedFields(steps, { where, question, known: ['Bo Lind'] })).toEqual({
      label: 'The ramp was iced over and the ferry was due',
      words:
        'The ramp was iced over and the ferry was due. I asked Femi to salt it, as Bo Lind was away.',
      where,
      taps: [],
      facts: [],
      questionKinds: storyFields({ words: 'It rained.' }, question).questionKinds,
      people: [{ name: 'Femi', as: 'someone' }],
      steps,
    });
  });

  it('is named by how the first step they gave starts, and is nowhere where they didn’t say', () => {
    expect(tappedFields({ ...steps, started: null }, {})).toMatchObject({
      label: 'I asked Femi to salt it',
      where: null,
    });
    // A tap is short, and named whole.
    const words = 'Somebody was away, and I looked after their part';
    expect(tappedFields({ ...steps, started: { words, by: 'tap' } }, {}).label).toBe(words);
    // Nor is where it was anybody, wherever that is.
    const told = {
      words: 'We told Kelp Kitchen to send salt, and Femi said yes',
      by: 'them' as const,
    };
    const where = { kind: 'volunteering' as const, name: 'Kelp Kitchen' };
    expect(tappedFields({ ...steps, did: told }, { where }).people).toEqual([
      { name: 'Femi', as: 'someone' },
    ]);
    // A name fillfree or their AI put in a tap is nobody they named.
    const tapped = { ...steps, did: { words: 'I asked Femi to salt it', by: 'tap' as const } };
    expect(tappedFields(tapped, {}).people).toEqual([]);
    expect(tappedFields({ started: null, did: null, ended: null }, {}).label).toBe('');
  });
});
