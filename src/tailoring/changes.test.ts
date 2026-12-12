import { describe, expect, it } from 'vitest';
import { INTER_FOR_TESTS } from '../documents/inter.fixture';
import { LINNEA } from '../documents/resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from '../documents/source-serif.fixture';
import { TEMPLATE_IDS } from '../documents/template-ids';
import { type FacesByTypeface, TEMPLATES } from '../documents/templates';
import { asksOf } from '../jobs/fit/asks';
import { Profile } from '../profiles/profile';
import { type Change, orderFor, tailored } from './changes';

const PLANNER = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Planning roles',
  summary: 'Route planner who keeps a fleet on time.',
  experience: [
    {
      id: 'x1',
      company: 'Northwind Freight',
      title: 'Route Planner',
      summary: 'Planning for three depots.',
      highlights: [
        'Trained 6 new planners',
        'Planned delivery routes for 40 drivers',
        'Moved the rota into SQL reports',
      ],
    },
    {
      id: 'x2',
      company: 'Harbour Ferries',
      title: 'Dispatcher',
      highlights: ['Ran route planning for the night ferries', 'Answered the depot phone'],
    },
  ],
  skills: [
    { id: 's1', name: 'Excel' },
    { id: 's2', name: 'SQL' },
    { id: 's3', name: 'Route planning' },
  ],
  projects: [{ id: 'q1', name: 'Rota Board', highlights: ['Shared the rota with 3 depots'] }],
});

/** The terms a posting for a planner asks for. */
const TERMS =
  asksOf({ title: 'Route Planner', company: 'Practice Studio', place: 'Leeds' }, [
    { headings: ['What you’ll bring'], lines: ['Route planning and SQL'] },
  ])?.terms ?? [];

const leads = (change: Change) => (change.kind === 'order' ? change.leads : []);

describe('the changes tailoring makes (SPEC 4.5)', () => {
  it('orders skills and job lines by the posting’s terms, the rest as they were', () => {
    const changes = orderFor(PLANNER, TERMS);
    expect(changes.map(({ kind, ...change }) => [kind, 'of' in change ? change.of : null])).toEqual(
      [
        ['order', { part: 'skills' }],
        ['order', { part: 'job', id: 'x1' }],
      ],
    );
    expect(changes.map(leads)).toEqual([['Route planning', 'SQL'], ['SQL']]);

    const resume = tailored(PLANNER, changes);
    expect(resume.skills.map(({ name }) => name)).toEqual(['Route planning', 'SQL', 'Excel']);
    expect(resume.experience[0]?.highlights).toEqual([
      'Moved the rota into SQL reports',
      'Trained 6 new planners',
      'Planned delivery routes for 40 drivers',
    ]);
    // A job whose lines already lead with the terms, and a project with none of them, stay.
    expect(resume.experience[1]).toEqual(PLANNER.experience[1]);
    expect(resume.projects).toEqual(PLANNER.projects);
  });

  it('makes the resume of the changes chosen alone, and leaves the profile as it was', () => {
    const before = structuredClone(PLANNER);
    const resume = tailored(PLANNER, [
      {
        kind: 'rewrite',
        at: { part: 'summary' },
        words: 'Route planner for busy fleets.',
        answers: '',
        flags: [],
      },
      {
        kind: 'rewrite',
        at: { part: 'job', id: 'x1', line: 'summary' },
        words: 'Route planning for three depots.',
        answers: '',
        flags: [],
      },
      {
        kind: 'rewrite',
        at: { part: 'job', id: 'x1', line: 1 },
        words: 'Planned routes for 40 drivers',
        answers: '',
        flags: [],
      },
      {
        kind: 'story',
        entry: 'e1',
        under: { part: 'project', id: 'q1' },
        words: 'Cut late deliveries by 30%',
        answers: '',
        flags: [],
        by: TERMS,
      },
    ]);

    expect(resume.summary).toBe('Route planner for busy fleets.');
    expect(resume.experience[0]?.summary).toBe('Route planning for three depots.');
    expect(resume.experience[0]?.highlights).toEqual([
      'Trained 6 new planners',
      'Planned routes for 40 drivers',
      'Moved the rota into SQL reports',
    ]);
    expect(resume.projects[0]?.highlights).toEqual([
      'Shared the rota with 3 depots',
      'Cut late deliveries by 30%',
    ]);
    expect({ ...resume, summary: '', experience: [], projects: [] }).toEqual({
      ...PLANNER,
      summary: '',
      experience: [],
      projects: [],
    });
    expect(PLANNER).toEqual(before);
  });

  it('places a story’s line by the posting’s terms, with no order chosen', () => {
    const story = (words: string, id = 'x2'): Change => ({
      kind: 'story',
      entry: 'e1',
      under: { part: 'job', id },
      words,
      answers: '',
      flags: [],
      by: TERMS,
    });
    const lines = (change: Change, at = 1) =>
      tailored(PLANNER, [change]).experience[at]?.highlights;

    // The dispatcher's lines already lead with the posting's terms, so no order is offered.
    const offered = orderFor(PLANNER, TERMS).map((change) => change.kind === 'order' && change.of);
    expect(offered).not.toContainEqual({ part: 'job', id: 'x2' });
    expect(lines(story('Moved the night rota into SQL reports'))).toEqual([
      'Ran route planning for the night ferries',
      'Moved the night rota into SQL reports',
      'Answered the depot phone',
    ]);
    expect(lines(story('Kept the depot open through the flood'))?.at(-1)).toBe(
      'Kept the depot open through the flood',
    );
    expect(lines(story('Rebuilt route planning after the flood', 'x1'), 0)?.[0]).toBe(
      'Rebuilt route planning after the flood',
    );
  });

  it('says lines in other words where they were, then adds stories, then orders', () => {
    const words = 'Kept the depot open through the flood';
    const story: Change = {
      kind: 'story',
      entry: 'e1',
      under: { part: 'job', id: 'x1' },
      words,
      answers: '',
      flags: [],
      by: TERMS,
    };
    const order = orderFor(PLANNER, TERMS).filter(
      (change) => change.kind === 'order' && change.of.part === 'job',
    );

    expect(tailored(PLANNER, [story]).experience[0]?.highlights.at(-1)).toBe(story.words);
    expect(tailored(PLANNER, [...order, story]).experience[0]?.highlights.at(-1)).toBe(story.words);
    expect(tailored(PLANNER, [...order, story]).experience[0]?.highlights[0]).toBe(
      'Moved the rota into SQL reports',
    );
    const rewrite: Change = {
      kind: 'rewrite',
      at: { part: 'job', id: 'x1', line: 2 },
      words: 'Moved the rota into SQL dashboards',
      answers: '',
      flags: [],
    };
    expect(tailored(PLANNER, [...order, rewrite]).experience[0]?.highlights[0]).toBe(rewrite.words);
  });

  it('gives a resume that sets in every template, with its changes in it', () => {
    const faces: FacesByTypeface = {
      inter: INTER_FOR_TESTS,
      'source-serif': SOURCE_SERIF_FOR_TESTS,
    };
    const was = LINNEA.experience[0]?.highlights[0] ?? '';
    const words = 'Brought 140 vessels into Ystad, up to 200 m in length, under supervision.';
    const resume = tailored(LINNEA, [
      {
        kind: 'rewrite',
        at: { part: 'job', id: 'e1', line: 0 },
        words,
        answers: '',
        flags: [],
      },
    ]);

    for (const id of TEMPLATE_IDS) {
      const text = Object.values(TEMPLATES[id].set(resume, faces).flows)
        .flat()
        .flatMap((block) =>
          block.kind === 'paragraph' ? [block.runs.map((r) => r.text).join('')] : [],
        )
        .join('\n');
      expect([id, text.includes(words), text.includes(was)]).toEqual([id, true, false]);
    }
  });
});
