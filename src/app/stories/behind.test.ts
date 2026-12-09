import { describe, expect, it } from 'vitest';
import type { BankEntry } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import { linesOf, storyBehind } from './behind';

/* "Dig behind the bullets", on a made-up deck officer's resume. */

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  experience: [
    {
      id: 'j1',
      company: 'Island Lines',
      title: 'Deckhand',
      start: '2016',
      end: '2020',
      highlights: ['Ran the night timetable for 3 islands'],
    },
    {
      id: 'j2',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2021',
      end: null,
      current: true,
      highlights: ['Trained three new deckhands on the radar', 'Cut the boarding wait by half'],
    },
    {
      id: 'j3',
      company: '',
      title: 'Relief skipper',
      start: '2015',
      end: '2016',
      // The same line as a later job's: asked once.
      highlights: ['Cut the boarding wait by half', 'Kept the summer rota'],
    },
  ],
  projects: [
    { id: 'pr1', name: 'Tide tables', highlights: ['Built 3 tide-table apps for the harbour'] },
  ],
  education: [
    {
      id: 'e1',
      institution: 'Harbour College',
      degree: 'Nautical science',
      highlights: ['Ran 2 night-navigation clubs'],
    },
  ],
});

const kept = (shelf: BankEntry['shelf'], label: string) => ({ shelf, label });

describe('the resume’s lines to dig behind', () => {
  it('are its jobs’ lines, the latest first, then its projects’ and its schools’, each once', () => {
    expect(linesOf(profile, [])).toEqual([
      {
        text: 'Trained three new deckhands on the radar',
        where: { kind: 'job', name: 'Harbour Ferries' },
        under: 'Deck officer, Harbour Ferries',
      },
      {
        text: 'Cut the boarding wait by half',
        where: { kind: 'job', name: 'Harbour Ferries' },
        under: 'Deck officer, Harbour Ferries',
      },
      {
        text: 'Ran the night timetable for 3 islands',
        where: { kind: 'job', name: 'Island Lines' },
        under: 'Deckhand, Island Lines',
      },
      // A job with no company is where its title says.
      {
        text: 'Kept the summer rota',
        where: { kind: 'job', name: 'Relief skipper' },
        under: 'Relief skipper',
      },
      {
        text: 'Built 3 tide-table apps for the harbour',
        where: { kind: 'project', name: 'Tide tables' },
        under: 'Tide tables',
      },
      {
        text: 'Ran 2 night-navigation clubs',
        where: { kind: 'school', name: 'Harbour College' },
        under: 'Nautical science, Harbour College',
      },
    ]);
  });

  it('leave out a line a kept story is behind, however it’s written', () => {
    const texts = linesOf(profile, [
      kept('stories', 'cut the boarding wait by half'),
      // Not a story: its line is still asked.
      kept('why', 'Trained three new deckhands on the radar'),
    ]).map(({ text }) => text);
    expect(texts).not.toContain('Cut the boarding wait by half');
    expect(texts).toContain('Trained three new deckhands on the radar');
    expect(texts).toHaveLength(5);
  });

  it('are none without a resume', () => {
    expect(linesOf(undefined, [])).toEqual([]);
  });
});

describe('the story behind a line', () => {
  const [line] = linesOf(profile, []);
  if (line === undefined) throw new Error('The resume has no lines.');

  it('is named by the line, where it happened, with their words and only the facts they kept', () => {
    expect(
      storyBehind(line, '  Two of them had never used radar, so I ran it with them every night. ', [
        'two of them had never used radar',
        'every night',
      ]),
    ).toEqual({
      label: 'Trained three new deckhands on the radar',
      words: 'Two of them had never used radar, so I ran it with them every night.',
      where: { kind: 'job', name: 'Harbour Ferries' },
      taps: [],
      facts: [
        { id: 'heard-1', text: 'two of them had never used radar', confirmed: true },
        { id: 'heard-2', text: 'every night', confirmed: true },
      ],
      questionKinds: ['a-time-when'],
    });
  });

  it('is known as told once kept, so its line isn’t asked again', () => {
    const story = storyBehind(line, 'I ran it with them every night.', ['every night']);
    expect(linesOf(profile, [kept('stories', story.label)]).map(({ text }) => text)).not.toContain(
      line.text,
    );
  });

  it('is named by the line cut at a word, where the line is longer than a label', () => {
    const long = { ...line, text: `${'Ran the night crossing '.repeat(8)}for a year` };
    const { label } = storyBehind(long, 'I did.', []);
    expect(label.length).toBeLessThanOrEqual(120);
    expect(label.endsWith('…')).toBe(true);
    expect(
      linesOf(
        Profile.parse({
          ...profile,
          experience: [{ ...profile.experience[1], highlights: [long.text] }],
          projects: [],
          education: [],
        }),
        [kept('stories', label)],
      ),
    ).toEqual([]);
  });
});
