import { describe, expect, it, vi } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { Profile } from '../profiles/profile';
import type { Answers } from './plan';
import { runOn, type FormPage } from './run';
import { fitWords } from './fit';

/*
 * A run making room in a form for a made-up person's jobs and schools, with the form's own "Add",
 * as Workday enters work history by the public descriptions its stand-in is built from.
 */

const answers: Answers = {
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
    experience: [
      {
        id: 'x1',
        title: 'Harbour Pilot',
        company: 'Practice Studio',
        start: '2021',
        current: true,
      },
      { id: 'x2', title: 'Deckhand', company: 'Ystad Ferries', start: '2017', end: '2021' },
    ],
    education: [{ id: 's1', institution: 'Example Maritime Academy', start: '2013', end: '2017' }],
  }),
  saved: [],
  workIn: null,
};

const field = (id: string, label: string, group = ''): Field => ({
  id,
  kind: 'text',
  label,
  group,
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

/**
 * A form in memory whose add buttons put a numbered group under their section, as a page's do:
 * a job's title and company, a school's name. `adds` are its buttons; a button named in `dead`
 * brings nothing. What was pressed is kept.
 */
function form(
  fields: Field[],
  adds: readonly { id: string; section: string }[],
  dead: readonly string[] = [],
) {
  const pressed: string[] = [];
  const count = { job: 0, school: 0 };
  const page: FormPage = {
    read: () => Promise.resolve(fields.map((each) => ({ ...each }))),
    fill: (id, fit) => {
      const target = fields.find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      target.value = fitWords(fit);
      return Promise.resolve({ done: true, value: target.value });
    },
    adds: () => Promise.resolve(adds),
    add: (id) => {
      pressed.push(id);
      if (dead.includes(id)) return Promise.resolve({ done: false, why: 'refused' });
      const section = adds.find((each) => each.id === id)?.section ?? '';
      if (section === 'Education') {
        count.school += 1;
        fields.push(
          field(`s${String(count.school)}`, 'School', `Education ${String(count.school)}`),
        );
      } else {
        count.job += 1;
        const group = `Work Experience ${String(count.job)}`;
        fields.push(
          field(`t${String(count.job)}`, 'Job Title', group),
          field(`c${String(count.job)}`, 'Company', group),
        );
      }
      return Promise.resolve({ done: true, value: section });
    },
  };
  return { page, pressed, fields };
}

const ADDS = [
  { id: 'add-job', section: 'Work Experience' },
  { id: 'add-school', section: 'Education' },
];
const now = () => Promise.resolve();

const held = (fields: readonly Field[]) =>
  Object.fromEntries(fields.map(({ id, value }) => [id, value]));

describe('a run on a form that takes jobs one at a time', () => {
  it('opens one, and fills it with the first that isn’t in yet', async () => {
    const lines = [
      [
        { label: 'title', value: 'Harbour Pilot' },
        { label: 'company', value: 'Practice Studio' },
      ],
    ];
    const fields: Field[] = [];
    let presses = 0;
    // Its “Add” can’t be pressed again while one is open.
    const page: FormPage = {
      ...form(fields, []).page,
      adds: () => Promise.resolve([{ id: 'add-job', section: 'Experience', lines }]),
      add: () => {
        presses += 1;
        if (fields.length > 0) return Promise.resolve({ done: false, why: 'gone' });
        fields.push(
          { ...field('t', 'Title', 'Experience 2'), lines },
          { ...field('c', 'Company', 'Experience 2'), lines },
        );
        return Promise.resolve({ done: true, value: 'Experience' });
      },
    };

    await runOn(page, answers, { wait: now });

    expect(presses).toBe(1);
    expect(held(fields)).toEqual({ t: 'Deckhand', c: 'Ystad Ferries' });
  });
});

describe('a run making room for the profile’s jobs and schools', () => {
  it('puts none away on a form that keeps the fields of each, though the page could', async () => {
    const { page, pressed, fields } = form([], ADDS);
    const putAway = vi.fn(() => Promise.resolve({ done: false, why: 'gone' } as const));

    const result = await runOn({ ...page, putAway }, answers, { wait: now });

    expect(putAway).not.toHaveBeenCalled();
    expect(pressed).toEqual(['add-job', 'add-job', 'add-school']);
    expect(held(fields)).toMatchObject({ t1: 'Harbour Pilot', t2: 'Deckhand' });
    expect(result).not.toHaveProperty('added');
    // Nor is a button that brings nothing there pressed a second time.
    const dead = form([], ADDS, ['add-job']);
    await runOn({ ...dead.page, putAway }, answers, { wait: now });
    expect(dead.pressed).toEqual(['add-job', 'add-school']);
  });

  it('fills a group the site misread from the resume with the profile’s job, whole', async () => {
    const cv: Field = { ...field('cv', 'Resume'), kind: 'file', value: [] };
    const group = 'Work Experience 1';
    const parts = [
      field('t1', 'Job Title', group),
      field('c1', 'Company', group),
      field('d1', 'Location', group),
    ];
    const { page, fields } = form([cv, ...parts], []);
    const attach = () => {
      cv.value = ['cv.pdf'];
      for (const each of fields) {
        if (each.id === 't1') each.value = 'Harbour Pilot (Contract)';
        if (each.id === 'c1') each.value = 'Practice Studio';
      }
      return Promise.resolve({ done: true, value: 'cv.pdf' } as const);
    };
    const resume = { name: 'cv.pdf', type: 'application/pdf', data: 'AAAA' };

    await runOn({ ...page, attach }, { ...answers, resume }, { wait: now });

    expect(held(fields)).toMatchObject({ t1: 'Harbour Pilot', c1: 'Practice Studio' });
  });

  it('presses each section’s “Add” once for each entry the form has no group for, then fills them', async () => {
    const { page, pressed, fields } = form([field('e1', 'Email')], ADDS);

    const result = await runOn(page, answers, { wait: now });

    expect(pressed).toEqual(['add-job', 'add-job', 'add-school']);
    expect(held(fields)).toEqual({
      e1: 'linnea.h@example.com',
      t1: 'Harbour Pilot',
      c1: 'Practice Studio',
      t2: 'Deckhand',
      c2: 'Ystad Ferries',
      s1: 'Example Maritime Academy',
    });
    expect(result.filled).toHaveLength(6);
  });

  it('adds only past the groups the form has already', async () => {
    const { page, pressed } = form(
      [field('t1', 'Job Title', 'Work Experience 1'), field('s1', 'School', 'Education 1')],
      ADDS,
    );

    await runOn(page, answers, { wait: now });

    expect(pressed).toEqual(['add-job']);
  });

  it('adds the job the form doesn’t name yet, and fills the new group from it', async () => {
    const title = { ...field('own', 'Job Title', 'Work Experience 1'), value: 'Deckhand' };
    const { page, fields } = form([title], [{ id: 'add-job', section: 'Work Experience' }]);
    // The page numbers its next group after the one it has.
    const next = 'Work Experience 2';
    const add = () => {
      fields.push(field('t2', 'Job Title', next), field('c2', 'Company', next));
      return Promise.resolve({ done: true as const, value: 'Work Experience' });
    };

    await runOn({ ...page, add }, answers, { wait: now });

    expect(held(fields)).toEqual({ own: 'Deckhand', t2: 'Harbour Pilot', c2: 'Practice Studio' });
  });

  it('adds nothing for a kind the form has no add button for, or past a press that brought nothing', async () => {
    const { page, pressed } = form(
      [],
      [{ id: 'add-job', section: 'Work Experience' }],
      ['add-job'],
    );

    await runOn(page, answers, { wait: now });

    // One press brought nothing: no second, and no school, which has no button.
    expect(pressed).toEqual(['add-job']);
  });

  it('adds none of a kind the form already asks about outside a numbered group', async () => {
    // An "Education" block shown from the start, unnumbered, with "+ Add another" under it.
    const { page, pressed } = form(
      [field('e1', 'School', 'Education'), field('e2', 'Degree'), field('e3', 'Email')],
      ADDS,
    );

    await runOn(page, answers, { wait: now });

    // Which entry that block is can't be told: no school is added. The jobs still are.
    expect(pressed).toEqual(['add-job', 'add-job']);
  });

  it('still fills the form where its add buttons can’t be read or pressed', async () => {
    const unread = form([field('e1', 'Email')], ADDS);
    const failing: FormPage = {
      ...unread.page,
      adds: () => Promise.reject(new Error('Unknown message')),
    };
    expect((await runOn(failing, answers, { wait: now })).filled).toHaveLength(1);

    const unpressed = form([field('e1', 'Email')], ADDS);
    const throwing: FormPage = {
      ...unpressed.page,
      add: () => Promise.reject(new Error('Nothing answered')),
    };
    expect((await runOn(throwing, answers, { wait: now })).filled).toHaveLength(1);
    expect(unpressed.fields).toHaveLength(1);
  });

  it('presses nothing for a button that adds something else, or once the run is stopped', async () => {
    const other = form([], [{ id: 'add-language', section: 'Languages' }]);
    await runOn(other.page, answers, { wait: now });
    expect(other.pressed).toEqual([]);

    const stopping = form([], ADDS);
    await runOn(stopping.page, answers, { wait: now, stopped: () => true });
    expect(stopping.pressed).toEqual([]);
  });

  it('puts the profile’s words over what the site wrote from the resume, in the plan after an “Add” too', async () => {
    const name = field('n', 'First name');
    const resume: Field = { ...field('r', 'Resume/CV'), kind: 'file', value: [], limits: {} };
    const { page: form_, pressed } = form(
      [name, resume],
      [{ id: 'add-job', section: 'Work Experience' }],
    );
    const filled: string[] = [];
    const page: FormPage = {
      ...form_,
      // As the page does: nothing in a field is replaced but exactly the words given as `over`.
      fill: (id, fit, over) => {
        if (id !== 'n') return form_.fill(id, fit);
        if (name.value !== '' && name.value !== over) {
          return Promise.resolve({ done: false, why: 'filled' });
        }
        name.value = fit.kind === 'text' ? fit.text : '';
        filled.push(`${id} over ${String(over)}`);
        return Promise.resolve({ done: true, value: name.value });
      },
      // The site reads the file itself, and writes its reading of the name.
      attach: (_id, file) => {
        resume.value = [file.name];
        name.value = 'Name From The Resume';
        return Promise.resolve({ done: true, value: file.name });
      },
    };
    const resumeFile = { name: 'linnea.pdf', type: 'application/pdf', data: 'JVBERgD/gAo=' };

    await runOn(page, { ...answers, resume: resumeFile }, { wait: () => Promise.resolve() });

    expect(pressed).toEqual(['add-job', 'add-job']);
    expect(filled).toEqual(['n over Name From The Resume']);
    expect(name.value).toBe('Linnea');
  });
});
