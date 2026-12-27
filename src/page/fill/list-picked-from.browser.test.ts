import { afterEach, describe, expect, it } from 'vitest';
import type { Fit } from '../../engine/fit';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { fill } from './fill';
import { listChoices, lookUp } from './lists';

/*
 * A list whose text field is read-only, as Workable's dropdowns are: nothing can be typed into it,
 * and its choice is picked once it's open. It's no locked field.
 */

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * Such a list as Workable's behaves, measured: a press or the down arrow opens it, and gives the
 * focus to a box in it that searches its choices; an Escape there shuts it, and one sent to its
 * field does nothing. `more` is written on the field, and `around` on what's round it.
 */
function dropdown(label: string, choices: readonly string[], { more = 'readonly', around = '' }) {
  const root = document.createElement('div');
  root.innerHTML = `
    <span id="q">${label}</span>
    <div ${around}><input id="list" ${around === '' ? 'role="combobox"' : ''}
      aria-haspopup="listbox" aria-expanded="false" aria-controls="choices" aria-autocomplete="list"
      aria-labelledby="q" placeholder="Select an option…" ${more}></div>`;
  document.body.append(root);
  const field = root.querySelector('input');
  if (field === null) throw new Error('no field');
  let open: HTMLElement | undefined;
  const shut = () => {
    open?.remove();
    open = undefined;
    field.setAttribute('aria-expanded', 'false');
    field.focus();
  };
  const show = () => {
    open = document.createElement('div');
    open.innerHTML = '<input class="search"><ul role="listbox" id="choices"></ul>';
    for (const choice of choices) {
      const option = document.createElement('li');
      option.setAttribute('role', 'option');
      option.textContent = choice;
      option.addEventListener('click', () => {
        field.value = choice;
        shut();
      });
      open.querySelector('ul')?.append(option);
    }
    open.addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') shut();
    });
    document.body.append(open);
    field.setAttribute('aria-expanded', 'true');
    open.querySelector('input')?.focus();
  };
  field.addEventListener('click', () => {
    if (open === undefined) show();
    else shut();
  });
  field.addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowDown' && open === undefined) show();
  });
  const typed: string[] = [];
  field.addEventListener('input', () => typed.push(field.value));
  const ids = new ElementIds();
  const read = (): Field => {
    const [found] = snapshotOf(root, ids);
    if (found === undefined) throw new Error('no field');
    return found;
  };
  const isOpen = () => document.querySelector('[role="listbox"]') !== null;
  return { ids, field, read, typed, isOpen };
}

const HARBOURS = ['Kelpwick', 'Fjordvik', 'Pellworth'];
const text = (words: string, more: Partial<Extract<Fit, { kind: 'text' }>> = {}): Fit => ({
  kind: 'text',
  text: words,
  sure: true,
  ...more,
});

describe('a list only picked from, read', () => {
  it.each([
    ['the field is the list', {}],
    ['a wrapper is the list', { around: 'role="combobox" aria-haspopup="listbox"' }],
  ])('is a question to answer, though its field is read-only, where %s', (_, how) => {
    expect(dropdown('Which harbour?', HARBOURS, how).read()).toMatchObject({
      kind: 'combobox',
      label: 'Which harbour?',
      value: '',
      options: [],
      locked: false,
    });
  });

  it.each([
    'readonly aria-readonly="true"',
    'readonly aria-disabled="true"',
    'readonly disabled',
    // A calendar isn't a list, so there's nothing in it to pick a choice from.
    'readonly aria-haspopup="dialog"',
    'readonly aria-haspopup="grid"',
  ])('is locked where it says so, or opens something else: %s', async (more) => {
    const { ids, field, read, isOpen } = dropdown('Which harbour?', HARBOURS, { more: 'readonly' });
    for (const [, name = '', value = ''] of more.matchAll(/([a-z-]+)(?:="([a-z]+)")?/g)) {
      field.setAttribute(name, value);
    }

    expect(read().locked).toBe(true);
    expect(await fill(read(), text('Fjordvik'), ids)).toEqual({ done: false, why: 'locked' });
    expect(isOpen()).toBe(false);
  });
});

describe('a list only picked from, filled', () => {
  it('shows its choices when opened, and is shut again after', async () => {
    const { ids, field, read, isOpen } = dropdown('Which harbour?', HARBOURS, {});

    expect((await listChoices(read(), ids)).map(({ label }) => label)).toEqual(HARBOURS);

    expect(isOpen()).toBe(false);
    expect(field.value).toBe('');
  });

  it('takes a choice, or the words of one, with nothing typed', async () => {
    const one = dropdown('Which harbour?', HARBOURS, {});
    const option = { label: 'Fjordvik', value: 'Fjordvik', chosen: false };
    const picked = await fill(one.read(), { kind: 'option', option, sure: true }, one.ids);
    expect(picked).toEqual({ done: true, value: 'Fjordvik' });
    document.body.replaceChildren();

    const other = dropdown('Country', ['Denmark', 'United Kingdom'], {});
    expect(await fill(other.read(), text('UK'), other.ids)).toEqual({
      done: true,
      value: 'United Kingdom',
    });
    expect([...one.typed, ...other.typed]).toEqual([]);
  });

  it('takes a school from all it shows, or its choice for one it doesn’t have', async () => {
    const schools = ['Kestrel Bay College', 'University of Saltmarsh', 'Other'];
    const one = dropdown('School', schools, {});
    const listed = text('Kestrel Bay College', { school: true });
    expect(await fill(one.read(), listed, one.ids)).toEqual({
      done: true,
      value: 'Kestrel Bay College',
    });
    document.body.replaceChildren();

    const other = dropdown('School', schools, {});
    expect(
      await fill(other.read(), text('Fjordside University', { school: true }), other.ids),
    ).toEqual({ done: true, value: 'Other', other: true });
    expect([...one.typed, ...other.typed]).toEqual([]);
  });

  it('chooses nothing where no choice says the words, and is shut again', async () => {
    const { ids, field, read, typed, isOpen } = dropdown('Which harbour?', HARBOURS, {});

    expect(await fill(read(), text('Nordholm'), ids)).toEqual({ done: false, why: 'refused' });

    expect(isOpen()).toBe(false);
    expect(field.value).toBe('');
    expect(typed).toEqual([]);
  });

  it('isn’t searched, as nothing can be typed into it', async () => {
    const { ids, read, typed, isOpen } = dropdown('Which harbour?', HARBOURS, {});

    expect(await lookUp(read(), 'Fjord', ids)).toEqual([]);

    expect(typed).toEqual([]);
    expect(isOpen()).toBe(false);
  });
});

describe('a list shut again', () => {
  /** A list opened from its field, which keeps the focus; and where each Escape after that goes. */
  function plainList(onEscape: (shut: () => void, beside: HTMLElement) => void) {
    const root = document.createElement('div');
    root.innerHTML = `
      <label for="town">Town</label>
      <input id="town" role="combobox" aria-expanded="false" aria-controls="towns">
      <ul role="listbox" id="towns" hidden><li role="option">Kelpwick</li></ul>
      <button type="button">Next</button>`;
    document.body.append(root);
    const field = root.querySelector('input');
    const list = root.querySelector('ul');
    const beside = root.querySelector('button');
    if (field === null || list === null || beside === null) throw new Error('no list');
    const show = (open: boolean) => {
      list.hidden = !open;
      field.setAttribute('aria-expanded', String(open));
    };
    const escapes: string[] = [];
    root.addEventListener('keydown', ({ key, target }) => {
      if (key === 'Escape') escapes.push(target === field ? 'field' : 'elsewhere');
    });
    field.addEventListener('keydown', ({ key }) => {
      if (key === 'ArrowDown') show(true);
      if (key === 'Escape')
        onEscape(() => {
          show(false);
        }, beside);
    });
    field.addEventListener('blur', () => {
      show(false);
    });
    const ids = new ElementIds();
    const [read] = snapshotOf(root, ids);
    if (read === undefined) throw new Error('no field');
    return { ids, read, list, escapes };
  }

  it('is sent nothing more once it’s shut, wherever the focus went', async () => {
    const { ids, read, list, escapes } = plainList((shut, beside) => {
      shut();
      beside.focus();
    });

    expect((await listChoices(read, ids)).map(({ label }) => label)).toEqual(['Kelpwick']);

    expect(list.hidden).toBe(true);
    expect(escapes).toEqual(['field']);
  });

  it('is sent one Escape, and left, where its field kept the focus and nothing came of it', async () => {
    const { ids, read, list, escapes } = plainList(() => undefined);

    expect((await listChoices(read, ids)).map(({ label }) => label)).toEqual(['Kelpwick']);

    expect(list.hidden).toBe(true);
    expect(escapes).toEqual(['field']);
  });
});
