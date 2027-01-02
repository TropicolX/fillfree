import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { FILLED_BY_AI } from '../../resume/ai-fill';
import { paperOf, wordsOf } from './own-paper';

const job = (n: number, more: object = {}) => ({
  id: `job-${String(n)}`,
  company: `Kelpline ${String(n)}`,
  title: 'Fleet Planner',
  start: '2017',
  end: '2021',
  ...more,
});

const profileOf = (more: object = {}) =>
  Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Mine',
    contact: { fullName: 'Ada Pike', email: 'ada@example.com', phone: '+1 555 0100 200' },
    ...more,
  });

/** Words with each space that doesn't break as one that does. */
const plain = (words: string) => words.replaceAll(/\s/gu, ' ');

/** What the paper says, a block to a list, a line to a string. */
const said = (...given: Parameters<typeof paperOf>) =>
  paperOf(...given).map((block) => block.map((line) => plain(wordsOf(line))));

/** Each part that's marked, and as what. */
const marked = (...given: Parameters<typeof paperOf>) =>
  paperOf(...given)
    .flat()
    .flatMap(({ parts }) => parts.flatMap(({ text, mark }) => (mark ? [[plain(text), mark]] : [])));

describe('what the person’s own paper says', () => {
  it('has who they are, their work and the rest, each thing on a line, and no part with nothing in it', () => {
    expect(
      said(
        profileOf({
          headline: 'Fleet Planner',
          contact: {
            fullName: 'Ada Pike',
            email: 'ada@example.com',
            phone: '+1 555 0100 200',
            location: { city: 'Kelpwick', country: 'Norway' },
          },
          experience: [job(1, { highlights: ['Moved the night crossings.', 'Wrote the rota.'] })],
          education: [
            {
              id: 's1',
              institution: 'Harbour College',
              degree: 'BSc',
              field: 'Tides',
              end: '2014',
            },
          ],
          skills: [
            { id: 'k1', name: 'Charts' },
            { id: 'k2', name: 'Radio' },
          ],
          languages: [{ id: 'l1', name: 'Norwegian' }],
        }),
      ),
    ).toEqual([
      ['Ada Pike', 'Fleet Planner, Kelpwick', 'ada@example.com · +1 555 0100 200'],
      ['Kelpline 1', 'Fleet Planner, 2017 to 2021', 'Moved the night crossings.'],
      ['BSc Tides, Harbour College, 2014', 'Charts, Radio', 'Norwegian'],
    ]);
    expect(said(profileOf())).toEqual([['Ada Pike', 'ada@example.com · +1 555 0100 200']]);
    expect(paperOf(profileOf({ contact: { fullName: '', email: '', phone: '' } }))).toEqual([]);
  });

  it('shows the first two roles, and counts the rest', () => {
    const rolesOf = (count: number) =>
      said(profileOf({ experience: Array.from({ length: count }, (_, n) => job(n + 1)) }))[1];

    expect(rolesOf(2)).not.toContain('and 0 more roles');
    expect(rolesOf(3)?.slice(-2)).toEqual(['Fleet Planner, 2017 to 2021', 'and 1 more role']);
    expect(rolesOf(6)).toContain('and 4 more roles');
    expect(rolesOf(6)).not.toContain('Kelpline 3');
  });

  it('always shows a role or a school with something to check, in its own place', () => {
    const jobs = Array.from({ length: 6 }, (_, n) => job(n + 1));
    const schools = ['a', 'b', 'c'].map((id) => ({ id, institution: `School ${id}` }));
    const paper = said(profileOf({ experience: jobs, education: schools }), [
      { field: 'experience.job-5.dates', reason: 'The dates were unclear' },
      { field: 'education.c.dates', reason: 'The dates were unclear' },
    ]);

    expect(paper[1]?.filter((line) => /^Kelpline|more/u.test(line))).toEqual([
      'Kelpline 1',
      'Kelpline 2',
      'Kelpline 5',
      'and 3 more roles',
    ]);
    expect(paper[2]).toEqual(['School a', 'School b', 'School c']);
  });

  it('shows four roles at most, however many have something to check, and points of the first alone', () => {
    const jobs = Array.from({ length: 6 }, (_, n) =>
      job(n + 1, { highlights: [`Point ${String(n + 1)}`] }),
    );
    const unsure = jobs.map(({ id }) => ({ field: `experience.${id}.dates`, reason: 'Unclear' }));
    const lines = said(profileOf({ experience: jobs }), unsure)[1];

    expect(lines?.filter((line) => /^Kelpline|^Point|more/u.test(line))).toEqual([
      ...['Kelpline 1', 'Point 1', 'Kelpline 2', 'Kelpline 3', 'Kelpline 4'],
      'and 2 more roles',
    ]);
  });

  it('marks what’s in doubt apart from what their AI filled in, and only that', () => {
    const profile = profileOf({
      headline: 'Fleet Planner',
      summary: 'Plans crossings.',
      experience: [job(1), job(11)],
      skills: [{ id: 'k1', name: 'Charts' }],
    });

    expect(
      marked(profile, [
        { field: 'contact.fullName', reason: 'Changed from all capitals' },
        { field: 'experience.job-1.dates', reason: 'The dates were unclear' },
        { field: 'skills', reason: FILLED_BY_AI },
      ]),
    ).toEqual([
      ['Ada Pike', 'doubt'],
      ['2017 to 2021', 'doubt'],
      ['Charts', 'added'],
    ]);
    expect(marked(profile)).toEqual([]);
    // A summary is long, so it's on the paper only while there's something in it to check.
    expect(said(profile).flat()).not.toContain('Plans crossings.');
    expect(marked(profile, [{ field: 'summary', reason: FILLED_BY_AI }])).toEqual([
      ['Plans crossings.', 'added'],
    ]);
  });

  it('names a role with no company by its title, once', () => {
    expect(said(profileOf({ experience: [job(1, { company: '' })] }))[1]).toEqual([
      'Fleet Planner',
      '2017 to 2021',
    ]);
  });
});
