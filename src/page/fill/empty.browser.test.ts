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

/**
 * A list as Greenhouse draws one with a choice made: the choice beside a text field that stays
 * empty, the field a few pixels wide, and buttons at the end. Backspace in the field clears it and
 * opens its menu, as react-select does, unless it's one that keeps its choice.
 */
function siteList(label: string, choice: string, { clears = true } = {}) {
  const id = label.toLowerCase().replace(/\W+/g, '-');
  const root = page(`
    <label for="${id}">${label}</label>
    <div class="control" style="display: flex">
      <div style="display: grid">
        <div class="single-value" style="grid-area: 1 / 1">${choice}</div>
        <div style="grid-area: 1 / 1">
          <input id="${id}" role="combobox" aria-autocomplete="list" aria-expanded="false"
            style="width: 4px; border: 0; padding: 0">
        </div>
      </div>
      ${clears ? '<button type="button" aria-label="Clear selections">×</button>' : ''}
      <button type="button" aria-label="Toggle flyout">▾</button>
    </div>`);
  const input = root.querySelector('input');
  const shown = root.querySelector('.single-value');
  if (input === null || shown === null) throw new Error('no list');
  const keys: string[] = [];
  input.addEventListener('keydown', ({ key }) => {
    keys.push(key);
    input.setAttribute('aria-expanded', 'true');
    if (key !== 'Backspace' || !clears) return;
    shown.className = 'placeholder';
    shown.textContent = 'Select...';
  });
  input.addEventListener('blur', () => {
    input.setAttribute('aria-expanded', 'false');
  });
  return { root, input, keys };
}

const EDITOR = `<div id="note" contenteditable="true" role="textbox" aria-label="A note"></div>`;

/**
 * A box that writes its own shape round what's typed, as Workable's dates do: a change that no key
 * going down came before is given back what it held. The keys it heard.
 */
function takesKeys(input: HTMLInputElement | null) {
  const keys: string[] = [];
  let [held, typed] = [input?.value ?? '', false];
  input?.addEventListener('keydown', ({ key }) => {
    keys.push(key);
    typed = true;
  });
  input?.addEventListener('input', () => {
    if (typed) held = input.value;
    else input.value = held;
    typed = false;
  });
  return keys;
}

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

  it('empties a box that takes a change only after a key, by pressing one', async () => {
    const root = page('<label>Start date <input value="03/2021"></label>');
    const { ids, field } = read(root);
    const keys = takesKeys(root.querySelector('input'));

    expect(await empty(field('Start date'), '03/2021', ids)).toEqual({ done: true });
    expect(root.querySelector('input')?.value).toBe('');
    expect(keys).toEqual(['Backspace']);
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

  it('clears a site’s own list by Backspace in it, as a person would, and leaves it shut', async () => {
    const list = siteList('Willing to travel?', 'Yes');
    const { ids, field } = read(list.root);
    expect(field('Willing to travel?').value).toBe('Yes');

    expect(await empty(field('Willing to travel?'), 'Yes', ids)).toEqual({ done: true });

    expect(field('Willing to travel?').value).toBe('');
    expect(list.input.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).not.toBe(list.input);
  });

  it('leaves a list that holds another choice by now, and one that keeps its choice', async () => {
    const list = siteList('Willing to travel?', 'No');
    const kept = siteList('Country', 'Norway', { clears: false });
    const { ids, field } = read(document.body);

    expect(await empty(field('Willing to travel?'), 'Yes', ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(list.keys).toEqual([]);
    expect(await empty(field('Country'), 'Norway', ids)).toEqual({ done: false, why: 'not-yet' });

    expect(field('Willing to travel?').value).toBe('No');
    expect(field('Country').value).toBe('Norway');
    expect(kept.input.getAttribute('aria-expanded')).toBe('false');
  });

  it('leaves a list that’s locked, on itself or on the text field in its wrapper, and a typeahead that holds its choice as words', async () => {
    const list = siteList('Willing to travel?', 'Yes');
    list.input.disabled = true;
    // The older way of marking a list: the box round the text field is the combobox.
    const wrapped = siteList('Willing to sail?', 'Yes');
    wrapped.input.removeAttribute('role');
    wrapped.input.disabled = true;
    const wrapper = wrapped.root.querySelector('.control');
    wrapper?.setAttribute('role', 'combobox');
    wrapper?.setAttribute('aria-label', 'Willing to sail?');
    const typeahead = page(`
      <label for="town">Town</label>
      <input id="town" role="combobox" aria-expanded="false" value="Bergen">`);
    const { ids, field } = read(document.body);

    expect(await empty(field('Willing to travel?'), 'Yes', ids)).toEqual({
      done: false,
      why: 'locked',
    });
    const sail = field('Willing to sail?');
    expect(sail.kind).toBe('combobox');
    expect(await empty(sail, String(sail.value), ids)).toEqual({ done: false, why: 'locked' });
    expect(await empty(field('Town'), 'Bergen', ids)).toEqual({ done: false, why: 'not-yet' });
    expect([...list.keys, ...wrapped.keys]).toEqual([]);
    expect(typeahead.querySelector('input')?.value).toBe('Bergen');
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
