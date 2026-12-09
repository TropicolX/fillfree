import { describe, expect, it } from 'vitest';
import { coverage, fitting, themesOf, withThemes, STORY_THEMES, themeOf, kindsFor } from './themes';
import { PRACTICE_QUESTIONS } from './practice';

describe('the themes of the questions interviewers ask most', () => {
  it('are each asked by one of interview practice’s questions', () => {
    expect(PRACTICE_QUESTIONS.map((question) => themeOf(question)?.id)).toEqual([
      'disagreement',
      'mistake',
      'lead',
      'deadline',
      'proud',
      'learning',
      'helping',
    ]);
    expect(STORY_THEMES).toHaveLength(PRACTICE_QUESTIONS.length);
  });

  it('give a story told for a question its theme, beside “a time when”, and none for no theme', () => {
    expect(kindsFor('Describe a time you mentored a new starter.')).toEqual([
      'a-time-when',
      'helping',
    ]);
    expect(kindsFor('Why do you want to work here?')).toEqual(['a-time-when']);
    expect(kindsFor(undefined)).toEqual(['a-time-when']);
  });

  it('put a story told from a spark on each theme that offers it too, and on none for “Something else”', () => {
    // Offered by taking the lead and helping someone, on a question about taking the lead.
    expect(
      kindsFor(
        'Tell us about a time you took the lead on a project.',
        'Someone was stuck and you stepped in',
      ),
    ).toEqual(['a-time-when', 'lead', 'helping']);
    // In the list's order, the question's own theme among them.
    expect(
      kindsFor('Describe a time you mentored a new starter.', 'You got someone new up to speed'),
    ).toEqual(['a-time-when', 'learning', 'helping']);
    // A spark of the question's theme alone adds nothing.
    expect(
      kindsFor('Tell us about a time you disagreed with a manager.', 'A plan you pushed back on'),
    ).toEqual(['a-time-when', 'disagreement']);
    // A question on no theme: its sparks fit most stories, and one a theme offers puts it there.
    expect(
      kindsFor('Tell us about something you did at work.', 'Someone was stuck and you stepped in'),
    ).toEqual(['a-time-when', 'lead', 'helping']);
    expect(
      kindsFor('Tell us about something you did at work.', 'You changed someone’s mind'),
    ).toEqual(['a-time-when']);
    // "Something else" keeps no spark.
    expect(kindsFor('Tell us about a time you took the lead on a project.', undefined)).toEqual([
      'a-time-when',
      'lead',
    ]);
  });
});

describe('the entries that fit a question (the fit check)', () => {
  const story = (id: string, ...themes: string[]) => ({
    id,
    shelf: 'stories' as const,
    questionKinds: ['a-time-when', ...themes],
  });

  it('are the stories kept on its theme, where it has one', () => {
    const entries = [story('a', 'lead'), story('b', 'disagreement', 'lead'), story('c')];
    expect(fitting('Tell us about a time you disagreed with your manager.', entries)).toEqual([
      entries[1],
    ]);
    expect(fitting('Tell us about a time you took the lead.', entries)).toEqual(
      entries.slice(0, 2),
    );
  });

  it('are all of them on a question with no theme, and every entry on another shelf', () => {
    const entries = [story('a', 'lead'), story('c')];
    expect(fitting('Tell us about a time you had to adapt quickly.', entries)).toEqual(entries);
    // "Team" puts this one on helping, which says nothing of how they work.
    const howIWork = { id: 'h', shelf: 'how-i-work' as const, questionKinds: ['how-you-work'] };
    expect(fitting('How do you like to work in a team?', [howIWork])).toEqual([howIWork]);
  });
});

describe('a story’s themes, as the person gives them', () => {
  it('are read from its kinds in the list’s order, and set with its other kinds kept', () => {
    expect(themesOf(['helping', 'a-time-when', 'lead', 'skill-check'])).toEqual([
      'lead',
      'helping',
    ]);
    expect(themesOf(['a-time-when'])).toEqual([]);
    expect(withThemes(['a-time-when', 'helping', 'skill-check'], ['proud', 'mistake'])).toEqual([
      'a-time-when',
      'skill-check',
      'mistake',
      'proud',
    ]);
    // Nothing that isn't a theme is set as one.
    expect(withThemes(['a-time-when', 'lead'], ['why', 'lead'])).toEqual(['a-time-when', 'lead']);
    expect(withThemes(['a-time-when', 'lead'], [])).toEqual(['a-time-when']);
  });
});

describe('which themes the stories cover', () => {
  it('counts the stories on each theme, and apart, those kept out of answers', () => {
    const covered = coverage([
      { questionKinds: ['a-time-when', 'lead'], private: false },
      { questionKinds: ['a-time-when', 'lead', 'helping'], private: false },
      { questionKinds: ['a-time-when', 'mistake'], private: true },
      { questionKinds: ['a-time-when'], private: false },
    ]);
    expect(covered.filter((each) => each.stories > 0).map(({ theme }) => theme)).toEqual([
      'lead',
      'helping',
    ]);
    expect(covered.find(({ theme }) => theme === 'lead')).toMatchObject({ stories: 2, private: 0 });
    expect(covered.find(({ theme }) => theme === 'mistake')).toMatchObject({
      stories: 0,
      private: 1,
    });
    expect(covered.map(({ name }) => name)).toEqual(STORY_THEMES.map(({ name }) => name));
    expect(coverage([]).every((each) => each.stories === 0 && each.private === 0)).toBe(true);
  });
});
