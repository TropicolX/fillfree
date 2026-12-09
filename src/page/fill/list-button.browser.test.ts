import { afterEach, describe, expect, it } from 'vitest';
import type { Fit } from '../../engine/fit';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { fill } from './fill';
import { listChoices } from './lists';

/*
 * A list asked as a button that shows its choice and opens its choices in a list box, as
 * Workday's lists are described (not measured): read as a list question, and filled by opening it
 * and pressing a choice, since nothing can be typed into it.
 */

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * A list as a button, "Select One" until something is chosen, whose choices are drawn at the end
 * of the page when it's pressed, and shut by a choice or by Escape. A press on the choice named
 * `ignoring` does nothing.
 */
function listButton(label: string, choices: readonly string[], more = '', ignoring = '') {
  const root = document.createElement('div');
  root.innerHTML = `
    <label for="list">${label}<abbr title="required">*</abbr></label>
    <button type="button" id="list" aria-haspopup="listbox" aria-expanded="false" ${more}>Select One</button>`;
  document.body.append(root);
  const button = root.querySelector('button');
  if (button === null) throw new Error('no button');
  let list: HTMLUListElement | null = null;
  const shut = () => {
    list?.remove();
    list = null;
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-controls');
  };
  button.addEventListener('click', () => {
    if (list !== null) {
      shut();
      return;
    }
    list = document.createElement('ul');
    list.id = 'list-choices';
    list.setAttribute('role', 'listbox');
    for (const choice of choices) {
      const option = document.createElement('li');
      option.setAttribute('role', 'option');
      option.textContent = choice;
      option.addEventListener('click', () => {
        if (choice === ignoring) return;
        button.textContent = choice;
        shut();
      });
      list.append(option);
    }
    document.body.append(list);
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', list.id);
  });
  button.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape') shut();
  });
  return { root, button };
}

/** The page read, and its one field. */
function read(root: Element) {
  const ids = new ElementIds();
  const field = (): Field => {
    const [found] = snapshotOf(root, ids);
    if (found === undefined) throw new Error('no field');
    return found;
  };
  return { ids, field };
}

const COUNTRIES = ['Denmark', 'Finland', 'Iceland', 'Norway'];
const text = (words: string): Fit => ({ kind: 'text', text: words, sure: true });

describe('a list asked as a button, read', () => {
  it('is a list question by its label, with no choices until it’s opened, and none chosen at “Select One”', () => {
    const { root } = listButton('Phone Device Type', ['Mobile', 'Home', 'Work']);

    expect(read(root).field()).toMatchObject({
      kind: 'combobox',
      label: 'Phone Device Type',
      value: '',
      options: [],
      required: true,
      locked: false,
    });
  });

  it('holds the choice it shows', () => {
    const { root, button } = listButton('Country', COUNTRIES);
    button.textContent = 'Norway';

    expect(read(root).field()).toMatchObject({ kind: 'combobox', value: 'Norway' });
  });

  it('isn’t a question in a toolbar, where it changes what’s shown', () => {
    const { root } = listButton('Sort by', ['Newest', 'Oldest']);
    root.setAttribute('role', 'toolbar');

    expect(snapshotOf(root, new ElementIds())).toEqual([]);
  });
});

describe('a list asked as a button, filled', () => {
  it('shows its choices when opened, and is shut again after', async () => {
    const { root, button } = listButton('Phone Device Type', ['Mobile', 'Home', 'Work']);
    const { ids, field } = read(root);

    expect(await listChoices(field(), ids)).toEqual([
      { label: 'Mobile', value: 'Mobile', chosen: false },
      { label: 'Home', value: 'Home', chosen: false },
      { label: 'Work', value: 'Work', chosen: false },
    ]);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('takes a choice by pressing it', async () => {
    const { root, button } = listButton('Phone Device Type', ['Mobile', 'Home', 'Work']);
    const { ids, field } = read(root);
    const fit: Fit = {
      kind: 'option',
      option: { label: 'Home', value: 'Home', chosen: false },
      sure: true,
    };

    expect(await fill(field(), fit, ids)).toEqual({ done: true, value: 'Home' });
    expect(button.textContent).toBe('Home');
  });

  it('takes words by the choice that says them, or a country by another of its names, with nothing typed', async () => {
    const first = listButton('Country', COUNTRIES);
    const one = read(first.root);
    expect(await fill(one.field(), text('Iceland'), one.ids)).toEqual({
      done: true,
      value: 'Iceland',
    });
    first.root.remove();

    const second = listButton('Country', ['Denmark', 'United Kingdom', 'United States']);
    const other = read(second.root);
    expect(await fill(other.field(), text('UK'), other.ids)).toEqual({
      done: true,
      value: 'United Kingdom',
    });
    expect(second.button.textContent).toBe('United Kingdom');
  });

  it('takes a degree by what it means where no choice says its words', async () => {
    const { root, button } = listButton('Degree', ["Associate's", "Bachelor's", "Master's"]);
    const { ids, field } = read(root);

    expect(await fill(field(), text('B.A.'), ids)).toEqual({ done: true, value: "Bachelor's" });
    expect(button.textContent).toBe("Bachelor's");
  });

  it('chooses nothing where no choice says the words, and is shut again', async () => {
    const { root, button } = listButton('Country', COUNTRIES);
    const { ids, field } = read(root);

    expect(await fill(field(), text('Portugal'), ids)).toEqual({ done: false, why: 'refused' });
    expect(button.textContent).toBe('Select One');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('says a press it ignored filled nothing, though it still shows an earlier choice', async () => {
    const { root, button } = listButton('Country', COUNTRIES, '', 'Norway');
    button.textContent = 'Denmark';
    const { ids, field } = read(root);

    expect(await fill(field(), text('Norway'), ids)).toEqual({ done: false, why: 'refused' });
    expect(button.textContent).toBe('Denmark');
  });

  it('is left alone when it’s locked', async () => {
    const { root } = listButton('Country', COUNTRIES, 'disabled');
    const { ids, field } = read(root);

    expect(field().locked).toBe(true);
    expect(await fill(field(), text('Norway'), ids)).toEqual({ done: false, why: 'locked' });
  });
});
