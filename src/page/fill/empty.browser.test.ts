import { afterEach, describe, expect, it } from 'vitest';
import type { Fit } from '../../engine/fit';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { empty } from './empty';
import { attach, fill } from './fill';

/* Taking out of a real page what fillfree put in, and nothing the person has changed since. */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

afterEach(() => {
  document.body.replaceChildren();
});

/** The page read afresh, and one of its fields by what it asks. */
function read(root: Element, ids = new ElementIds()) {
  const field = (label: string): Field => {
    const found = snapshotOf(root, ids).find((each) => each.label === label);
    if (found === undefined) throw new Error(`no field "${label}"`);
    return found;
  };
  return { ids, field };
}

const text = (words: string): Fit => ({ kind: 'text', text: words, sure: true });

/** How many times each event reached an element. */
function heard(element: Element | null) {
  const counts = { input: 0, change: 0 };
  element?.addEventListener('input', () => (counts.input += 1));
  element?.addEventListener('change', () => (counts.change += 1));
  return counts;
}

const EDITOR = `<div id="note" contenteditable="true" role="textbox" aria-label="A note"></div>`;

describe('taking out what fillfree put in', () => {
  it('empties a box and a text area of the words it put in, as the page’s own code notices', async () => {
    const root = page(`
      <label for="name">Preferred name</label><input id="name">
      <label for="why">Why this role?</label><textarea id="why"></textarea>`);
    const { ids, field } = read(root);
    await fill(field('Preferred name'), text('Linnea'), ids);
    await fill(field('Why this role?'), text('The tides.'), ids);
    const events = heard(root.querySelector('#name'));

    expect(await empty(field('Preferred name'), 'Linnea', ids)).toEqual({ done: true });
    expect(await empty(field('Why this role?'), 'The tides.', ids)).toEqual({ done: true });

    expect(root.querySelector<HTMLInputElement>('#name')?.value).toBe('');
    expect(root.querySelector<HTMLTextAreaElement>('#why')?.value).toBe('');
    expect(events).toEqual({ input: 1, change: 1 });
  });

  it('leaves a field the person has changed since: it’s theirs', async () => {
    const root = page(`<label for="name">Preferred name</label><input id="name">`);
    const { ids, field } = read(root);
    await fill(field('Preferred name'), text('Linnea'), ids);
    const box = root.querySelector<HTMLInputElement>('#name');
    if (box) box.value = 'Linn';

    expect(await empty(field('Preferred name'), 'Linnea', ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(box?.value).toBe('Linn');
  });

  it('puts a native list back on the choice that says none is made, or on no choice', async () => {
    const root = page(`
      <label for="port">Port</label>
      <select id="port"><option value="">Select...</option><option value="d">Dover</option></select>
      <label for="boat">Boat</label>
      <select id="boat"><option value="t">A tug</option><option value="f">A ferry</option></select>`);
    const { ids, field } = read(root);
    const option = (label: string, value: string): Fit => ({
      kind: 'option',
      option: { label, value, chosen: false },
      sure: true,
    });
    await fill(field('Port'), option('Dover', 'd'), ids);
    const boat = root.querySelector<HTMLSelectElement>('#boat');
    if (boat) boat.value = 'f';

    expect(await empty(field('Port'), 'Dover', ids)).toEqual({ done: true });
    expect(root.querySelector<HTMLSelectElement>('#port')?.value).toBe('');
    // One the person set to something else is left, and one with no "none" goes to no choice.
    expect(await empty(field('Boat'), 'A tug', ids)).toEqual({ done: false, why: 'changed' });
    expect(await empty(field('Boat'), 'A ferry', ids)).toEqual({ done: true });
    expect(boat?.selectedIndex).toBe(-1);
  });

  it('leaves a radio button pressed, and says it can’t take that out: a person can’t uncheck one either', async () => {
    const root = page(`
      <fieldset><legend>Open to moving?</legend>
        <label><input type="radio" name="move" value="y"> Yes</label>
        <label><input type="radio" name="move" value="n"> No</label>
      </fieldset>`);
    const { ids, field } = read(root);
    const no = field('Open to moving?').options.find(({ label }) => label === 'No');
    if (no === undefined) throw new Error('no choice');
    await fill(field('Open to moving?'), { kind: 'option', option: no, sure: true }, ids);

    expect(await empty(field('Open to moving?'), 'No', ids)).toEqual({
      done: false,
      why: 'not-yet',
    });
    expect(await empty(field('Open to moving?'), 'Yes', ids)).toEqual({
      done: false,
      why: 'changed',
    });
    // Nothing on the page was touched: a page that keeps its own record still agrees with it.
    expect(root.querySelector<HTMLInputElement>('[value="n"]')?.checked).toBe(true);
  });

  it('takes an attached file out of its input, where it’s still the one fillfree attached', async () => {
    const root = page(`<label for="cv">Resume</label><input id="cv" type="file">`);
    const { ids, field } = read(root);
    attach(field('Resume'), new File(['%PDF'], 'linnea.pdf', { type: 'application/pdf' }), ids);
    const input = root.querySelector<HTMLInputElement>('#cv');
    expect(input?.files).toHaveLength(1);

    expect(await empty(field('Resume'), 'another.pdf', ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(await empty(field('Resume'), 'linnea.pdf', ids)).toEqual({ done: true });
    expect(input?.files).toHaveLength(0);
  });

  it('empties a rich-text editor of the words it typed', async () => {
    const root = page(EDITOR);
    const { ids, field } = read(root);
    await fill(field('A note'), text('The tides, mostly.'), ids);
    expect(root.querySelector('#note')?.textContent).toBe('The tides, mostly.');

    expect(await empty(field('A note'), 'Something else', ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(await empty(field('A note'), 'The tides, mostly.', ids)).toEqual({ done: true });
    expect(root.querySelector('#note')?.textContent).toBe('');
  });

  it('empties an editor that keeps its own record of the words, by telling it of the deleting', async () => {
    // As Lexical and Slate do: every change comes through "beforeinput", is taken into the
    // editor's own record, and drawn from it a moment later.
    const root = page(EDITOR);
    const editor = root.querySelector<HTMLElement>('#note');
    if (editor === null) throw new Error('no editor');
    let record = '';
    editor.addEventListener('beforeinput', (event) => {
      event.preventDefault();
      if (event.inputType === 'insertText') record += event.data ?? '';
      if (event.inputType.startsWith('delete')) record = '';
      setTimeout(() => (editor.textContent = record), 30);
    });
    const { ids, field } = read(root);
    await fill(field('A note'), text('The tides, mostly.'), ids);
    await expect.poll(() => editor.textContent).toBe('The tides, mostly.');

    expect(await empty(field('A note'), 'The tides, mostly.', ids)).toEqual({ done: true });
    expect(record).toBe('');
    expect(editor.textContent).toBe('');
  });

  it('says it couldn’t empty an editor that draws its words back from its own record', async () => {
    // One that takes no notice of "beforeinput" or of the browser's deleting, and redraws.
    const root = page(EDITOR);
    const editor = root.querySelector<HTMLElement>('#note');
    if (editor === null) throw new Error('no editor');
    const { ids, field } = read(root);
    await fill(field('A note'), text('The tides, mostly.'), ids);
    new MutationObserver(() => {
      if (editor.textContent !== 'The tides, mostly.') {
        setTimeout(() => (editor.textContent = 'The tides, mostly.'), 30);
      }
    }).observe(editor, { childList: true, characterData: true, subtree: true });

    expect(await empty(field('A note'), 'The tides, mostly.', ids)).toEqual({
      done: false,
      why: 'not-yet',
    });
    expect(editor.textContent).toBe('The tides, mostly.');
  });

  it('says so of what it can’t take out, a field that’s locked, and one that has gone', async () => {
    const root = page(`
      <div>
        <label>Will you need sponsorship?</label>
        <div><button aria-pressed="true">Yes</button><button aria-pressed="false">No</button></div>
      </div>
      <label for="id">Employee ID</label><input id="id" value="A1" readonly>
      <label for="gone">Nickname</label><input id="gone" value="Linn">`);
    const { ids, field } = read(root);
    const nickname = field('Nickname');
    root.querySelector('#gone')?.remove();

    // An answer given by pressing a site's own button has no way out a page is sure to take.
    expect(await empty(field('Will you need sponsorship?'), 'Yes', ids)).toEqual({
      done: false,
      why: 'not-yet',
    });
    expect(await empty(field('Employee ID'), 'A1', ids)).toEqual({ done: false, why: 'locked' });
    expect(await empty(nickname, 'Linn', ids)).toEqual({ done: false, why: 'gone' });
  });
});
