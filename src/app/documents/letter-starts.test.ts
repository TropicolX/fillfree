import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import { FLOOD, OF, PLANNER, QUIZ, story } from '../../letters/letter.fixture';
import type { LetterOf } from '../../letters/request';
import { Profile } from '../../profiles/profile';
import { aTitle, linesLeft, MOST_STARTS, startsOf, titleSaid, type Start } from './letter-starts';

/** What they said on the why shelf: what they want next, or why this job where it names one. */
const said = (words: string, more: Record<string, unknown> = {}) =>
  BankEntry.parse({
    id: `w-${words}`,
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'why',
    words,
    ...more,
  });

const WANTS = said(
  'I want to plan for a bigger fleet, and lead the people who do it. Ideally soon.',
);

const starts = (over: Partial<LetterOf> = {}) => startsOf({ ...OF, ...over }, 'job-1');
/** What of a line is marked, as it's read. */
const marked = ({ words, marks }: Start) => marks.map(({ from, to }) => words.slice(from, to));
/** The planner with other jobs. */
const worked = (experience: readonly Record<string, unknown>[], more = {}) =>
  Profile.parse({ ...PLANNER, experience, projects: [], ...more });

describe('the lines a letter can start with', () => {
  it('gives their job beside this one, what they did that it asks about, and what they want', () => {
    expect(
      starts({ entries: [FLOOD, QUIZ, WANTS] }).map(({ words, from }) => [words, from]),
    ).toEqual([
      [
        'I’ve been a Route Planner at Northwind Freight since 2021, and I’d like to talk about your Transport Planner role.',
        { of: 'job', name: 'Northwind Freight' },
      ],
      [
        'At Northwind Freight, I moved every route from a flooded depot to the other two in one night.',
        { of: 'story', name: 'Story 1' },
      ],
      ['I want to plan for a bigger fleet, and lead the people who do it.', { of: 'wants' }],
    ]);
  });

  it('marks what the job asks for, in what’s theirs', () => {
    const [role, did] = starts({
      entries: [FLOOD],
      parts: [{ headings: ['What you’ll bring'], lines: ['Route planning, night work'] }],
    });
    // Of the title they're writing to, which is in the line whatever they've been, nothing.
    expect(role === undefined ? [] : marked(role)).toEqual(['Planner']);
    // "Night work" is asked for as "night", as "work" says little.
    expect(did === undefined ? [] : marked(did)).toEqual(['night']);

    const skilled = worked([
      {
        id: 'x1',
        company: 'Parcel',
        title: 'Designer',
        highlights: ['Built the route planning tool'],
      },
    ]);
    const [, built] = starts({
      profile: skilled,
      entries: [],
      parts: [{ headings: ['What you’ll bring'], lines: ['Route planning, night work'] }],
    });
    expect(built === undefined ? [] : marked(built)).toEqual(['route planning']);
  });

  it('marks no verb a posting only says in passing', () => {
    const [, built] = starts({
      profile: worked([
        { id: 'x1', company: 'Parcel', title: 'Designer', highlights: ['Built the depot’s rota'] },
      ]),
      entries: [],
      parts: [{ headings: ['What you’ll bring'], lines: ['A rota you’ve built for a depot'] }],
    });
    expect(built === undefined ? [] : marked(built)).toEqual(['depot’s rota']);
  });

  it('gives something else they did where they haven’t said what they want', () => {
    const lines = starts({ entries: [FLOOD] }).map(({ words }) => words);
    expect(lines).toHaveLength(MOST_STARTS);
    expect(lines[2]).toBe('On Rota Board, I shared the rota with 3 depots.');
  });

  it('puts what shares most of the posting first, and nothing that shares none of it', () => {
    const profile = worked([
      {
        id: 'x1',
        company: 'Northwind Freight',
        title: 'Planner',
        highlights: [
          'Organised the summer party',
          'Kept 12 depots stocked',
          'Built the rotas and routes for a van fleet',
        ],
      },
    ]);
    expect(starts({ profile, entries: [] }).map(({ words }) => words)).toEqual([
      'I was a Planner at Northwind Freight, and I’d like to talk about your Transport Planner role.',
      'At Northwind Freight, I built the rotas and routes for a van fleet.',
      'At Northwind Freight, I kept 12 depots stocked.',
    ]);
  });

  it('says a thing they did once, where a story and their resume both tell it', () => {
    const profile = worked([
      {
        id: 'x1',
        company: 'Northwind Freight',
        title: 'Planner',
        highlights: ['Moved the flooded depot’s routes overnight', 'Built rotas for a van fleet'],
      },
    ]);
    expect(starts({ profile, entries: [FLOOD] }).map(({ words }) => words)).toEqual([
      expect.stringContaining('I was a Planner'),
      'At Northwind Freight, I moved every route from a flooded depot to the other two in one night.',
      'At Northwind Freight, I built rotas for a van fleet.',
    ]);
  });

  it('says other people by role, and never a private story, or a fact not confirmed', () => {
    const helped = story([['moved the routes with my manager, Priya, in one night', true]]);
    const hidden = story([['moved every depot, route and rota', true]], { private: true });
    const unsure = story([['planned every depot, route and rota', false]]);
    const profile = worked([{ id: 'x1', company: 'Northwind Freight', title: 'Planner' }]);
    const lines = starts({ profile, entries: [hidden, unsure, helped] }).map(({ words }) => words);
    expect(lines).toEqual([
      expect.stringContaining('I was a Planner'),
      'At Northwind Freight, I moved the routes with my manager in one night.',
    ]);
  });

  it('prefers what drew them to this job, and takes only a sentence of theirs', () => {
    const why = said('My mum drives for you, and I’d like to plan her routes.', { jobId: 'job-1' });
    const other = said('I love the sea and everything on it.', { jobId: 'job-2' });
    const last = (entries: readonly BankEntry[]) => starts({ profile: worked([]), entries }).at(-1);

    expect(last([other, WANTS, why])).toMatchObject({ words: why.words, from: { of: 'why' } });
    expect(last([other])).toBeUndefined();
    // A list isn't a sentence, nor are two words.
    expect(last([said('growth, remote, a bigger fleet')])).toBeUndefined();
    expect(last([said('I grow')])).toBeUndefined();
    expect(last([said('I want a bigger fleet')])).toMatchObject({
      words: 'I want a bigger fleet.',
    });
    expect(last([said('I want a bigger fleet', { private: true })])).toBeUndefined();
  });

  it.each([
    [{ current: true, start: '2021-04' }, 'I’ve been a Mate at Tidewell since 2021, and'],
    [{ current: true }, 'I’m a Mate at Tidewell, and'],
    [{ start: '2018', end: '2021-03' }, 'I was a Mate at Tidewell until 2021, and'],
    [{}, 'I was a Mate at Tidewell, and'],
  ])('says when they were there as far as their resume does', (when, opens) => {
    const profile = worked([{ id: 'x1', company: 'Tidewell', title: 'Mate', ...when }]);
    expect(starts({ profile, entries: [] })[0]?.words.startsWith(opens)).toBe(true);
  });

  it('takes the job they’re in over a later one they left, and no job without a title', () => {
    const profile = worked([
      { id: 'x1', company: 'Later', title: 'Cook', start: '2024', end: '2025' },
      { id: 'x2', company: 'Now', title: 'Mate', start: '2020', current: true },
      { id: 'x3', company: 'Untitled', title: '', start: '2025', current: true },
    ]);
    expect(starts({ profile, entries: [] })[0]?.words).toContain('a Mate at Now since 2020');
    expect(starts({ profile: worked([]), entries: [] })).toEqual([]);
  });

  it('says a title as it’s said, and one too long to say as "this role"', () => {
    const to = (title: string) =>
      starts({ entries: [], job: { ...OF.job, title } })[0]?.words.split('talk about ')[1];
    expect(to('Product Designer, Growth (Remote, UK)')).toBe('your Product Designer role.');
    expect(to('Harbour Pilot - Night shift')).toBe('your Harbour Pilot role.');
    expect(to('VP, Marketing')).toBe('your VP, Marketing role.');
    expect(to('Long '.repeat(20))).toBe('this role.');
    expect(titleSaid('(Remote)')).toBe('');
  });

  it.each([
    ['Deck Officer', 'a Deck Officer'],
    ['Engineer', 'an Engineer'],
    ['UX Designer', 'a UX Designer'],
    ['User Researcher', 'a User Researcher'],
    ['Unit Manager', 'a Unit Manager'],
    ['Undertaker', 'an Undertaker'],
    ['HR Manager', 'an HR Manager'],
    ['LEAD ENGINEER', 'a LEAD ENGINEER'],
    ['Honorary Fellow', 'an Honorary Fellow'],
    ['Head of Design', 'Head of Design'],
    ['CTO', 'CTO'],
    ['Co-founder', 'Co-founder'],
  ])('says "%s" as "%s"', (title, as) => {
    expect(aTitle(title)).toBe(as);
  });

  it('leaves out a line longer than about three of the letter’s own', () => {
    const profile = worked([
      {
        id: 'x1',
        company: 'Now',
        title: 'Mate',
        highlights: [`Built ${'routes and rotas '.repeat(14)}`],
      },
    ]);
    expect(starts({ profile, entries: [] })).toHaveLength(1);
  });
});

describe('the lines still to add to a letter', () => {
  const lines = ['I plan routes.', 'I led a team.', 'I want a bigger fleet.'].map(
    (words): Start => ({ words, from: { of: 'wants' }, marks: [] }),
  );
  const left = (words: string) => linesLeft(lines, words).map((line) => line.words);

  it('are all of them while it’s empty, and those not in it while it holds only some', () => {
    expect(left('')).toEqual(['I plan routes.', 'I led a team.', 'I want a bigger fleet.']);
    expect(left(' \n')).toHaveLength(3);
    expect(left('I led a team.')).toEqual(['I plan routes.', 'I want a bigger fleet.']);
    expect(left('I led a team.\n\nI plan routes.')).toEqual(['I want a bigger fleet.']);
    expect(left('I led a team.\n\nI plan routes.\n\nI want a bigger fleet.')).toEqual([]);
  });

  it('are none once anything in it is their own', () => {
    expect(left('Hello')).toEqual([]);
    expect(left('I led a team. Twice.')).toEqual([]);
    expect(left('I led a team.\n\nAnd')).toEqual([]);
  });
});
