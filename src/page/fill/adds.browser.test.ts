import { afterEach, describe, expect, it } from 'vitest';
import { snapshotOf } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { addsOf, pressAdd } from './adds';

/*
 * A form's own buttons that add a group of questions, read with what each adds, and one pressed
 * the way a run makes room for a job or a school, on a real page.
 */

afterEach(() => {
  document.body.replaceChildren();
});

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

/** A section whose "Add" puts a numbered group of questions under its heading. */
function section(heading: string, button: string) {
  const root = page(`
    <section>
      <h3>${heading}</h3>
      <div class="groups"></div>
      ${button}
    </section>`);
  const groups = root.querySelector('.groups');
  let count = 0;
  root.querySelector('button')?.addEventListener('click', () => {
    count += 1;
    groups?.insertAdjacentHTML(
      'beforeend',
      `<fieldset><legend>${heading} ${String(count)}</legend>
        <label for="title-${String(count)}">Job Title</label><input id="title-${String(count)}">
      </fieldset>`,
    );
  });
  return root;
}

const sections = (root: Element, ids = new ElementIds()) =>
  addsOf(root, ids).map(({ section }) => section);

describe('a form’s add buttons, read', () => {
  it('names what each adds by the rest of its name, or by the heading it’s under', () => {
    const root = page(`
      <button type="button" aria-label="Add Work Experience">Add</button>
      <section><h3>Education</h3><button type="button">Add</button></section>
      <section><h3>Languages</h3><button type="button">+ Add another</button></section>
      <div role="button">Add a website</div>`);

    expect(sections(root)).toEqual(['Work Experience', 'Education', 'Languages', 'website']);
  });

  it('takes the section’s heading, not the legend of a group it added before', async () => {
    const root = section('Work Experience', '<button type="button">Add</button>');
    const ids = new ElementIds();
    const [add] = addsOf(root, ids);
    await pressAdd(root, add?.id ?? '', ids);

    expect(sections(root, ids)).toEqual(['Work Experience']);
  });

  it('leaves out a button that would send its form, or a link that leaves the page, whatever it’s called', () => {
    const root = page(`
      <form>
        <h3>Work Experience</h3>
        <button>Add</button>
        <button type="submit">Add and continue</button>
        <button type="button">Add another</button>
      </form>
      <h3>Websites</h3>
      <a role="button" href="/websites/new">Add a website</a>
      <a href="/education/new"><span role="button">Add</span></a>
      <form><button type="submit"><div role="button">Add another</div></button></form>`);

    // Only the one that does nothing but what the page's own script makes it do: a press on one
    // inside a link or a submit button goes up to it.
    expect(sections(root)).toEqual(['Work Experience']);
  });

  it('leaves out buttons that add nothing to the form, are hidden or locked, or sit in a toolbar', () => {
    const root = page(`
      <button type="button">Save and Continue</button>
      <button type="button">Address book</button>
      <button type="button" hidden>Add Education</button>
      <button type="button" disabled>Add Education</button>
      <div role="toolbar"><button type="button">Add filter</button></div>`);

    expect(addsOf(root, new ElementIds())).toEqual([]);
  });
});

describe('an add button, pressed', () => {
  it('is done once the form asks more, with what it adds', async () => {
    const root = section('Work Experience', '<button type="button">Add</button>');
    const ids = new ElementIds();
    const [add] = addsOf(root, ids);

    expect(await pressAdd(root, add?.id ?? '', ids)).toEqual({
      done: true,
      value: 'Work Experience',
    });
    expect(snapshotOf(root, ids).map(({ label, group }) => [label, group])).toEqual([
      ['Job Title', 'Work Experience 1'],
    ]);
  });

  it('says a press that brought nothing was refused', async () => {
    const root = page('<h3>Education</h3><button type="button">Add</button>');
    const ids = new ElementIds();
    const [add] = addsOf(root, ids);

    expect(await pressAdd(root, add?.id ?? '', ids)).toEqual({ done: false, why: 'refused' });
  });

  it('presses only one of the form’s add buttons: any other element, or one gone, is left', async () => {
    const root = page(`
      <button type="button" id="save">Save and Continue</button>
      <h3>Education</h3><button type="button" id="add">Add</button>`);
    const ids = new ElementIds();
    const [add] = addsOf(root, ids);
    let saved = 0;
    root.querySelector('#save')?.addEventListener('click', () => (saved += 1));
    const save = root.querySelector('#save');
    if (save === null) throw new Error('no button');

    expect(await pressAdd(root, ids.idOf(save), ids)).toEqual({ done: false, why: 'gone' });
    expect(saved).toBe(0);
    root.querySelector('#add')?.remove();
    expect(await pressAdd(root, add?.id ?? '', ids)).toEqual({ done: false, why: 'gone' });
  });
});
