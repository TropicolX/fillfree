import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { byFit, sharedWords, trackOf } from './best-fit';

/* How many of a question's words an entry shares, and the order a question's entries go in. */

const told = (
  createdAt: number,
  words: string,
  more: { label?: string; facts?: string[] } = {},
) => ({
  createdAt,
  words,
  label: more.label ?? '',
  facts: (more.facts ?? []).map((text) => ({ text })),
});

describe('a profile’s track', () => {
  it('is the work it’s for: its name, headline, jobs’ titles and skills, never where it was', () => {
    const engineer = Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Engineering roles',
      contact: { fullName: 'Kofi Asante' },
      headline: 'Payments engineer',
      experience: [{ id: 'x1', company: 'Northwind Freight', title: 'Platform developer' }],
      education: [{ id: 'd1', institution: 'Coastal College', degree: 'BSc' }],
      skills: [{ id: 's1', name: 'Rust' }],
    });

    expect(trackOf(engineer)).toBe(
      'Engineering roles\nPayments engineer\nPlatform developer\nRust',
    );
    expect(trackOf({ ...engineer, headline: '', experience: [], skills: [] })).toBe(
      'Engineering roles',
    );
  });
});

describe('the words an entry shares with a question', () => {
  it('meets a word told another way: "automated" and "automation", "help" and "helped"', () => {
    expect(sharedWords('How have you used automation?', 'I automated the rota.')).toBe(1);
    expect(sharedWords('Who have you helped?', 'I help new starters.')).toBe(1);
  });

  it('counts each of the question’s words once, however often the entry says it', () => {
    expect(sharedWords('Which budget did you own?', 'The budget, the budget again.')).toBe(1);
  });

  it('counts none of the words a question is asked in, nor a word too short to say anything', () => {
    expect(
      sharedWords(
        'Tell us about a time you had to describe a situation to your team.',
        'At the time I told my team about the situation, as I had to.',
      ),
    ).toBe(1);
  });

  it('counts none of the words a language uses all the time, in any of them', () => {
    expect(sharedWords('Warum ist diese Stelle nicht neu?', 'Diese Arbeit war nicht leicht.')).toBe(
      0,
    );
  });

  it('reads a word the same with its accents or its capitals', () => {
    expect(sharedWords('Parlez-nous de votre équipe.', 'Mon EQUIPE a tout changé.')).toBe(1);
  });
});

describe('the order a question’s entries are tried in', () => {
  it('puts first the entry that shares most of its words, its label and facts too', () => {
    const none = told(3, 'I swapped the shifts round.');
    const words = told(1, 'I automated the ferry rota.');
    const label = told(2, 'Shifts swapped.', { label: 'Automated rota', facts: ['A manual rota'] });

    expect(byFit('When did you automate a manual process?', [none, words, label])).toEqual([
      label,
      words,
      none,
    ]);
  });

  it('puts first, of those that share as many of its words, the one that fits the profile’s track', () => {
    const technical = told(
      1,
      'The payments service kept timing out, so I rebuilt its queue in Rust.',
    );
    const writing = told(2, 'The style guide confused everyone, so I rewrote it in plain words.');
    const track = 'Engineering roles\nPayments engineer\nRust\nDistributed systems';
    const asked = 'Tell us about a time you solved a hard problem.';

    expect(byFit(asked, [writing, technical], track)).toEqual([technical, writing]);
    expect(byFit(asked, [writing, technical])).toEqual([writing, technical]);
    // The question's words come first: a story that shares more of them goes before the track.
    const solved = told(3, 'The style guide confused everyone. I solved it in plain words.');
    expect(byFit(asked, [technical, solved], track)).toEqual([solved, technical]);
  });

  it('keeps those that share as many newest first', () => {
    const older = told(1, 'I swapped the shifts round.');
    const newer = told(2, 'I moved the meeting.');

    expect(byFit('When did you automate a manual process?', [older, newer])).toEqual([
      newer,
      older,
    ]);
  });
});
