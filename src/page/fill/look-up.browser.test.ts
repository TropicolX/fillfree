import { afterEach, describe, expect, it } from 'vitest';
import type { Fit } from '../../engine/fit';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { fill } from './fill';
import { lookUp } from './lists';

/*
 * What a box that lists what's typed into it offers for some words, read on a real page the way
 * a person would see it, and the one they pick taken by their search.
 */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

afterEach(() => {
  document.body.replaceChildren();
});

/** The page read, and its one box. */
function read(root: Element) {
  const ids = new ElementIds();
  const field = (): Field => {
    const [found] = snapshotOf(root, ids);
    if (found === undefined) throw new Error('no field');
    return found;
  };
  return { ids, field };
}

const LOCATION = 'Current location';
const PLACES = ['Portland, OR, USA', 'Portland, ME, USA', 'Porto, Portugal', 'Ystad, Sweden'];

/**
 * A box that lists places holding the words typed, as Ashby's does:
 * no list until it's typed in, a list named by `aria-controls` once it is, nothing for no words,
 * and Escape shuts it. With `steps`, each a delay in milliseconds, the list is drawn a part at a
 * time, as one whose lookup answers late and in pieces.
 */
function lookupBox(places: readonly string[], steps: readonly number[] = []) {
  const root = page(`
    <label for="where">${LOCATION}</label>
    <input id="where" role="combobox" aria-expanded="false" aria-autocomplete="list">
    <ul id="where-list" role="listbox" hidden></ul>`);
  const input = root.querySelector('input');
  const list = root.querySelector('ul');
  if (input === null || list === null) throw new Error('no box');
  const typed: string[] = [];
  const shut = () => {
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
  };
  const draw = (found: readonly string[]) => {
    list.replaceChildren();
    for (const place of found) {
      const option = document.createElement('li');
      option.setAttribute('role', 'option');
      option.textContent = place;
      option.addEventListener('click', () => {
        input.value = place;
        shut();
      });
      list.append(option);
    }
    list.hidden = false;
    input.setAttribute('aria-controls', 'where-list');
    input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('input', () => {
    typed.push(input.value);
    const words = input.value.toLowerCase();
    if (words === '') {
      shut();
      return;
    }
    const found = places.filter((each) => each.toLowerCase().includes(words));
    if (steps.length === 0) {
      draw(found);
      return;
    }
    // Drawn a part at a time: the first part after the first delay, the rest after the last.
    steps.forEach((delay, index) => {
      setTimeout(() => {
        if (input.value.toLowerCase() === words) {
          draw(found.slice(0, index === steps.length - 1 ? found.length : index + 1));
        }
      }, delay);
    });
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') shut();
  });
  return { root, input, list, typed };
}

const labels = (options: readonly { label: string }[]) => options.map(({ label }) => label);

describe('what a box that lists what’s typed into it offers', () => {
  it('types the words, reads what it lists, and takes the words out again, the list shut', async () => {
    const { root, input, list, typed } = lookupBox(PLACES);
    const { ids, field } = read(root);

    expect(labels(await lookUp(field(), 'Port', ids))).toEqual([
      'Portland, OR, USA',
      'Portland, ME, USA',
      'Porto, Portugal',
    ]);
    expect(typed).toEqual(['Port', '']);
    expect(input.value).toBe('');
    expect(list.hidden).toBe(true);
  });

  it('waits for a list that answers late and in parts, and takes it once it stays as it is', async () => {
    const { root } = lookupBox(PLACES, [150, 250]);
    const { ids, field } = read(root);

    expect(labels(await lookUp(field(), 'Portland', ids))).toEqual([
      'Portland, OR, USA',
      'Portland, ME, USA',
    ]);
  });

  it('offers nothing where it finds nothing, and leaves the box empty', async () => {
    const { root, input } = lookupBox(PLACES);
    const { ids, field } = read(root);

    expect(await lookUp(field(), 'Atlantis', ids)).toEqual([]);
    expect(input.value).toBe('');
  });

  it('offers each place once, as plain choices', async () => {
    const { root } = lookupBox(['Ystad, Sweden', 'Ystad, Sweden', 'Ystads kommun, Sweden']);
    const { ids, field } = read(root);

    expect(await lookUp(field(), 'Ystad', ids)).toEqual([
      { label: 'Ystad, Sweden', value: 'Ystad, Sweden', chosen: false },
      { label: 'Ystads kommun, Sweden', value: 'Ystads kommun, Sweden', chosen: false },
    ]);
  });

  it('types nothing into a box that’s locked', async () => {
    const { root, input, typed } = lookupBox(PLACES);
    input.disabled = true;
    const { ids, field } = read(root);

    expect(await lookUp(field(), 'Port', ids)).toEqual([]);
    expect(typed).toEqual([]);
  });
});

describe('taking the one the person picked', () => {
  const picked = (place: string, search: string): Fit => ({
    kind: 'text',
    text: place,
    sure: true,
    search,
  });

  it('types their search, and presses the option that says the place they picked', async () => {
    const { root, input, typed } = lookupBox(PLACES);
    const { ids, field } = read(root);

    expect(await fill(field(), picked('Portland, ME, USA', 'Port'), ids)).toEqual({
      done: true,
      value: 'Portland, ME, USA',
    });
    expect(typed[0]).toBe('Port');
    expect(input.value).toBe('Portland, ME, USA');
  });

  it('takes nothing, and leaves the box empty, where the list no longer offers it', async () => {
    const { root, input } = lookupBox(['Portland, OR, USA']);
    const { ids, field } = read(root);

    expect(await fill(field(), picked('Portland, ME, USA', 'Port'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(input.value).toBe('');
  });
});
