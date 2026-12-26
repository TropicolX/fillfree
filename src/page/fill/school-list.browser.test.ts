import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fit } from '../../engine/fit';
import { snapshotOf } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import type { FillResult } from './basics';
import { fill } from './fill';

/*
 * A school chosen in a list of thousands that only shows what's searched for, as Greenhouse's does:
 * the first of them till something is typed, then the ones whose names hold the words exactly, a
 * moment later, with "Loading..." till then. The waits are on a clock the test moves.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

const SCHOOLS = [
  'Fjordside University',
  'Kestrel Bay College',
  'Northbay Institute of Technology (NIT)',
  'Otherton Brothers University',
  'University of Saltmarsh - Fjordside',
  'University of Saltmarsh, Northbay',
  'University of Ystad',
];

interface Way {
  /** How long an answer takes. */
  late?: number;
  /** Whether it says it's looking meanwhile. */
  says?: boolean;
  /** The choice that takes no press. */
  ignoring?: string;
}

/** A searched list, on a page of its own, and the words it was searched for. */
function schoolList(schools: readonly string[], { late = 400, says = true, ignoring }: Way = {}) {
  const root = document.createElement('div');
  root.innerHTML = `
    <label for="school">School</label>
    <input id="school" role="combobox" aria-expanded="false" aria-autocomplete="list">
    <div id="school-list" role="listbox" hidden></div>`;
  document.body.append(root);
  const input = root.querySelector('input');
  const list = root.querySelector('div');
  if (input === null || list === null) throw new Error('no list');
  const searches: string[] = [];
  let asked = 0;
  let chosen = '';
  const shut = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-controls');
  };
  const show = () => {
    const words = input.value.trim().toLowerCase();
    const found = schools.filter((school) => school.toLowerCase().includes(words)).slice(0, 3);
    list.replaceChildren(
      ...found.map((school) => {
        const option = document.createElement('div');
        option.setAttribute('role', 'option');
        option.textContent = school;
        option.addEventListener('click', () => {
          if (school === ignoring) return;
          chosen = school;
          input.value = school;
          shut();
        });
        return option;
      }),
    );
  };
  input.addEventListener('input', () => {
    const ask = (asked += 1);
    if (input.value !== '') searches.push(input.value);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', list.id);
    if (says) {
      const notice = document.createElement('div');
      notice.className = 'select__menu-notice--loading';
      notice.textContent = 'Loading...';
      list.replaceChildren(notice);
    }
    setTimeout(() => {
      if (ask === asked) show();
    }, late);
  });
  // Left, it throws away what was typed and not chosen.
  input.addEventListener('blur', () => {
    input.value = chosen;
    shut();
  });
  return { root, input, searches };
}

/** Fills the list with a school, and says how long it took. */
async function choose(root: Element, school: string) {
  const ids = new ElementIds();
  const [field] = snapshotOf(root, ids);
  if (field === undefined) throw new Error('no field');
  const fitted: Fit = { kind: 'text', text: school, sure: true, school: true };
  const started = Date.now();
  const work = fill(field, fitted, ids);
  const state = { settled: false };
  void work.finally(() => (state.settled = true));
  while (!state.settled && Date.now() < started + 60_000) await vi.advanceTimersToNextTimerAsync();
  return { result: await work, took: Date.now() - started };
}

describe('a school in a searched list', () => {
  it('is found where the list only shows it once it’s searched for', async () => {
    const { root, input, searches } = schoolList([...SCHOOLS, 'Other']);
    const { result } = await choose(root, 'University of Ystad');
    expect(result).toEqual({ done: true, value: 'University of Ystad' });
    expect(input.value).toBe('University of Ystad');
    expect(searches).toEqual(['University of Ystad']);
  });

  it('is found though the list writes it another way than they do', async () => {
    const { root, searches } = schoolList([...SCHOOLS, 'Other']);
    const { result } = await choose(root, 'The University of Saltmarsh, Northbay');
    expect(result).toEqual({ done: true, value: 'University of Saltmarsh, Northbay' });
    expect(searches).toEqual([
      'The University of Saltmarsh, Northbay',
      'University of Saltmarsh, Northbay',
    ]);
  });

  it('is found where the list takes a while, and says it’s looking', async () => {
    const { root } = schoolList([...SCHOOLS, 'Other'], { late: 3000 });
    const { result } = await choose(root, 'University of Ystad');
    expect(result).toEqual({ done: true, value: 'University of Ystad' });
  });

  it('is “Other” where the list doesn’t have it, found by searching for that too', async () => {
    const { root, input, searches } = schoolList([...SCHOOLS, 'Other']);
    const { result, took } = await choose(root, 'Pellworm University');
    expect(result).toEqual({ done: true, value: 'Other', other: true });
    expect(input.value).toBe('Other');
    expect(searches).toEqual(['Pellworm University', 'pellworm', 'Other']);
    // Each search is over once the list has answered, not once the most it may take is up.
    expect(took).toBeLessThan(3 * 700);
  });

  it('is “Other” in a list that never says it’s looking, once it has had its time', async () => {
    const { root } = schoolList([...SCHOOLS, 'School not listed'], { says: false });
    const { result } = await choose(root, 'Pellworm University');
    expect(result).toEqual({ done: true, value: 'School not listed', other: true });
  });

  it('is left to them where the list has one it could be, the list shut and nothing typed', async () => {
    const { root, input } = schoolList([...SCHOOLS, 'Other']);
    const { result } = await choose(root, 'University of Saltmarsh');
    expect(result).toEqual({ done: false, why: 'refused' });
    expect(input.value).toBe('');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('is left to them where the list doesn’t have it, nor an “Other”', async () => {
    const { root, input } = schoolList(SCHOOLS);
    const { result } = await choose(root, 'Pellworm University');
    expect(result).toEqual({ done: false, why: 'refused' });
    expect(input.value).toBe('');
  });

  it('isn’t said to be chosen where the list took no press', async () => {
    const { root } = schoolList([...SCHOOLS, 'Other'], { ignoring: 'Other' });
    const { result } = await choose(root, 'Pellworm University');
    expect(result).toEqual({ done: false, why: 'refused' });
  });

  it('is left alone in a list that’s locked', async () => {
    const { root, input, searches } = schoolList([...SCHOOLS, 'Other']);
    const ids = new ElementIds();
    const [field] = snapshotOf(root, ids);
    if (field === undefined) throw new Error('no field');
    input.readOnly = true;
    const fitted: Fit = { kind: 'text', text: 'University of Ystad', sure: true, school: true };
    expect(await fill(field, fitted, ids)).toEqual({ done: false, why: 'locked' });
    expect(searches).toEqual([]);
  });
});

describe('a school in a list whose wrapper is the combobox', () => {
  it('is left alone where the box inside is locked', async () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <span id="asks">School</span>
      <div role="combobox" aria-labelledby="asks" aria-expanded="false"><input readonly></div>`;
    document.body.append(root);
    const { result, took } = await choose(root, 'University of Ystad');
    expect(result).toEqual({ done: false, why: 'locked' });
    expect(took).toBe(0);
  });
});

describe('a school in a list asked as a button', () => {
  /** Shows all its choices once it's pressed. */
  function button(choices: readonly string[]) {
    const root = document.createElement('div');
    root.innerHTML = `
      <label for="school">School</label>
      <button type="button" id="school" aria-haspopup="listbox" aria-expanded="false">Select One</button>
      <div id="school-list" role="listbox" hidden>
        ${choices.map((choice) => `<div role="option">${choice}</div>`).join('')}
      </div>`;
    document.body.append(root);
    const opener = root.querySelector('button');
    const list = root.querySelector('div');
    if (opener === null || list === null) throw new Error('no button');
    const put = (open: boolean) => {
      list.hidden = !open;
      opener.setAttribute('aria-expanded', String(open));
      if (open) opener.setAttribute('aria-controls', list.id);
      else opener.removeAttribute('aria-controls');
    };
    opener.addEventListener('click', () => {
      put(list.hidden !== false);
    });
    opener.addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') put(false);
    });
    list.addEventListener('click', ({ target }) => {
      if (target instanceof Element) opener.textContent = target.textContent;
      put(false);
    });
    return { root, opener };
  }

  it.each<[string, FillResult]>([
    [
      'Northbay Institute of Technology',
      { done: true, value: 'Northbay Institute of Technology (NIT)' },
    ],
    ['Pellworm University', { done: true, value: 'Other', other: true }],
    ['University of Saltmarsh', { done: false, why: 'refused' }],
  ])('answers %s from what it shows', async (school, expected) => {
    const { root, opener } = button([...SCHOOLS, 'Other']);
    const { result } = await choose(root, school);
    expect(result).toEqual(expected);
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    if (!expected.done) expect(opener.textContent).toBe('Select One');
  });
});
