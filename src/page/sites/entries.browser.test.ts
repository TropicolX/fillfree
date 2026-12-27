import { afterEach, describe, expect, it } from 'vitest';
import { entryAround, linesBeside, sectionNamed } from './entries';

/* A site that takes jobs and schools one at a time, and shows those that are in as words. */

const WORKABLE = 'apply.workable.com';

afterEach(() => {
  document.body.replaceChildren();
});

/** One that's in, as Workable draws its line. */
const line = (parts: Record<string, string>) => `
  <li><div data-ui="group">
    ${Object.entries(parts)
      .map(
        ([name, words]) =>
          `<dl><dt>${name}</dt><dd data-ui="${name}"><span>${words}</span></dd></dl>`,
      )
      .join('')}
    <a data-ui="edit-section" role="button" aria-label="Edit">Edit</a>
  </div></li>`;

/** Its two sections, with these lines in the first, and a job and a school open or not. */
function form({ jobs = [], open = false }: { jobs?: Record<string, string>[]; open?: boolean }) {
  const editor = (id: string) =>
    open ? `<li><div data-ui="editor"><label>${id} <input id="${id}"></label></div></li>` : '';
  const root = document.createElement('form');
  root.innerHTML = `
    <label>Email <input id="email"></label>
    <div data-ui="experience">
      <button type="button" id="add-job">+ Add</button><input id="stray">
      <ul>${editor('title')}${jobs.map(line).join('')}</ul>
    </div>
    <div data-ui="education">
      <button type="button" id="add-school">+ Add</button>
      <ul>${editor('school')}</ul>
    </div>`;
  document.body.append(root);
  return (id: string) => {
    const element = root.querySelector(`#${id}`);
    if (element === null) throw new Error(`no ${id}`);
    return element;
  };
}

const PILOT = { title: 'Harbour Pilot', company: 'Practice Studio', field_of_study: 'Ferries' };

describe('a form that takes jobs one at a time', () => {
  it('says what’s in already beside its button, a part at a time, and nothing of the other section', () => {
    const at = form({ jobs: [{ title: 'Deckhand' }, PILOT] });

    expect(linesBeside(at('add-job'), WORKABLE)).toEqual([
      [{ label: 'title', value: 'Deckhand' }],
      [
        { label: 'title', value: 'Harbour Pilot' },
        { label: 'company', value: 'Practice Studio' },
        { label: 'field_of_study', value: 'Ferries' },
      ],
    ]);
    expect(linesBeside(at('add-school'), WORKABLE)).toEqual([]);
  });

  it('numbers the one that’s open after those that are in', () => {
    const at = form({ jobs: [PILOT], open: true });

    const job = entryAround(at('title'), WORKABLE);
    expect(job?.group).toBe('Experience 2');
    expect(job?.lines).toHaveLength(1);
    expect(entryAround(at('school'), WORKABLE)).toEqual({ group: 'Education 1', lines: [] });
  });

  it('is found by the name fillfree has for it, on that site alone', () => {
    form({ jobs: [PILOT] });

    expect(sectionNamed(document, 'Experience', WORKABLE)?.lines()).toHaveLength(1);
    expect(sectionNamed(document, 'Education', WORKABLE)?.lines()).toEqual([]);
    expect(sectionNamed(document, 'Languages', WORKABLE)).toBeUndefined();
    expect(sectionNamed(document, 'Experience')).toBeUndefined();
    document.body.replaceChildren();
    expect(sectionNamed(document, 'Experience', WORKABLE)).toBeUndefined();
  });

  it('is none of these: a field outside a section, one beside the open job, and another site', () => {
    const at = form({ jobs: [PILOT], open: true });

    expect(entryAround(at('email'), WORKABLE)).toBeUndefined();
    expect(entryAround(at('stray'), WORKABLE)).toBeUndefined();
    expect(linesBeside(at('email'), WORKABLE)).toBeUndefined();
    expect(entryAround(at('title'), 'careers.example.com')).toBeUndefined();
    expect(entryAround(at('title'))).toBeUndefined();
    expect(linesBeside(at('add-job'))).toBeUndefined();
  });
});
