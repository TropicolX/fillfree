import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../ui/tokens.css';
import { ComboBox } from '../../ui/components/ComboBox';
import type { Fit } from '../../engine/fit';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { fill as fillIn } from './fill';
import { listChoices as choicesIn, lookUp as lookUpIn } from './lists';

/* Lists and typeaheads on a real page, filled and read the way the page's own code will notice. */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

/*
 * A list is waited for as a person waits, a second and a half and up to five while it says it's
 * looking, and these tests are of those waits. They run on a clock the test moves (`onTheClock`):
 * in real time they took 20 seconds.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/**
 * Waits for `work` with the clock moved on a few milliseconds at a time, so what the page and the
 * code waiting on it do at each moment happens in the order it would in real time.
 */
async function onTheClock<T>(work: Promise<T>): Promise<T> {
  const state = { settled: false };
  work.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  const until = Date.now() + 60_000;
  while (!state.settled && Date.now() < until) await vi.advanceTimersToNextTimerAsync();
  return work;
}

const fill = (...args: Parameters<typeof fillIn>) => onTheClock(fillIn(...args));
const listChoices = (...args: Parameters<typeof choicesIn>) => onTheClock(choicesIn(...args));
const lookUp = (...args: Parameters<typeof lookUpIn>) => onTheClock(lookUpIn(...args));

/** The page read, and one of its fields by what it asks. */
function read(root: Element) {
  const ids = new ElementIds();
  const fields = snapshotOf(root, ids);
  const field = (label: string): Field => {
    const found = fields.find((each) => each.label === label);
    if (found === undefined) throw new Error(`no field "${label}"`);
    return found;
  };
  return { ids, field };
}

const text = (words: string): Fit => ({ kind: 'text', text: words, sure: true });

/**
 * A typeahead as many sites write one by hand: a box that shows the countries holding what's
 * typed, and takes the one pressed. One that `needsKey` looks nothing up for words that arrive
 * with no key pressed before them, as Lever's location box does. One
 * that's `late` shows them that many milliseconds after the words change, with no sign meanwhile
 * that it's looking.
 */
function plainTypeahead(countries: readonly string[], { needsKey = false, late = 0 } = {}) {
  const root = page(`
    <label for="where">Country of residence</label>
    <input id="where" role="combobox" aria-expanded="false" aria-autocomplete="list">
    <ul id="where-list" role="listbox" hidden></ul>`);
  const input = root.querySelector('input');
  const list = root.querySelector('ul');
  if (input === null || list === null) throw new Error('no typeahead');
  let keyed = false;
  let asked = 0;
  input.addEventListener('keydown', () => (keyed = true));
  input.addEventListener('input', () => {
    list.replaceChildren();
    if (needsKey && !keyed) return;
    keyed = false;
    const typed = input.value.toLowerCase();
    const show = () => {
      for (const country of countries.filter((each) => each.toLowerCase().includes(typed))) {
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.textContent = country;
        option.addEventListener('click', () => {
          input.value = country;
          list.hidden = true;
        });
        list.append(option);
      }
      list.hidden = false;
      input.setAttribute('aria-controls', 'where-list');
      input.setAttribute('aria-expanded', 'true');
    };
    if (late === 0) {
      show();
      return;
    }
    const ask = (asked += 1);
    setTimeout(() => {
      if (ask === asked) show();
    }, late);
  });
  return root;
}

describe('filling a typeahead', () => {
  it('types into one, and presses the option that names the words', async () => {
    const root = plainTypeahead(['Norway', 'Sweden', 'Switzerland']);
    const { ids, field } = read(root);
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(root.querySelector('input')?.value).toBe('Sweden');
  });

  it('presses a key before the words change, as typing does, for a list that looks up on a key', async () => {
    const root = plainTypeahead(['Norway', 'Sweden', 'Switzerland'], { needsKey: true });
    const { ids, field } = read(root);
    const order: string[] = [];
    for (const type of ['keydown', 'input', 'keyup']) {
      root.querySelector('input')?.addEventListener(type, () => order.push(type));
    }

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(order.slice(0, 3)).toEqual(['keydown', 'input', 'keyup']);
  });

  it('searches a list of places by the town, and takes the one that is theirs by its parts', async () => {
    const root = plainTypeahead(['Portland, OR, USA', 'Portland, ME, USA', 'Ystad, SWE']);
    const { ids, field } = read(root);
    const typed: string[] = [];
    const input = root.querySelector('input');
    input?.addEventListener('input', () => typed.push(input.value));
    const place = (city: string, region = '', country = ''): Fit => ({
      kind: 'text',
      text: [city, region, country].filter(Boolean).join(', '),
      sure: true,
      place: { city, region, country },
    });

    expect(await fill(field('Country of residence'), place('Portland', 'OR'), ids)).toEqual({
      done: true,
      value: 'Portland, OR, USA',
    });
    // The town alone was typed: no list holds "Portland, OR" as a profile writes it.
    expect(typed[0]).toBe('Portland');

    // A town with nothing to tell its places apart is the person's to pick: the words come out.
    if (input) input.value = '';
    expect(await fill(field('Country of residence'), place('Portland'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(input?.value).toBe('');
  });

  it('types a country by its full name, which the list can find', async () => {
    const root = plainTypeahead(['United Kingdom', 'United States']);
    const { ids, field } = read(root);
    expect(await fill(field('Country of residence'), text('UK'), ids)).toEqual({
      done: true,
      value: 'United Kingdom',
    });
  });

  it('takes its words out again when no option names them, and says so', async () => {
    const root = plainTypeahead(['Norway', 'Denmark']);
    const { ids, field } = read(root);
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(root.querySelector('input')?.value).toBe('');
  });

  it('waits a second and a half for a list that gives no sign it’s looking, as a person would', async () => {
    const root = plainTypeahead(['Norway', 'Sweden'], { late: 1200 });
    const { ids, field } = read(root);
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
  });

  it('gives up on a list with no sign it’s looking that shows nothing in a second and a half', async () => {
    const root = plainTypeahead(['Norway', 'Sweden'], { late: 1800 });
    const { ids, field } = read(root);
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(root.querySelector('input')?.value).toBe('');
  });

  /** react-select's notices, as Greenhouse's lists show them. */
  const LOADING = '<div class="select__menu-notice select__menu-notice--loading">Loading...</div>';
  const NO_OPTIONS =
    '<div class="select__menu-notice select__menu-notice--no-options">No options</div>';

  /**
   * A list as Greenhouse's are drawn: the choice shows beside a text
   * field that's emptied as the choice is made, and its options leave the page. Words typed and
   * not chosen are thrown away as the field is left. With `ignoring`, a press on an option does
   * nothing. With `label`, it asks that. With `loading`, its choices are searched by the words
   * typed and shown that many milliseconds later, "Loading..." till then, as Greenhouse's
   * education lists fetch theirs. With `opensOnKeyUp`, as those lists do too, measured: a key
   * coming up opens it, and an Escape sent as a script sends one doesn't shut it; only leaving
   * the field does. With `searchesOpen`, as they do as well: words typed while it's shut open it and
   * are never searched for.
   */
  function besideList(
    choices: readonly string[],
    {
      ignoring = false,
      label = 'Country of residence',
      loading = 0,
      opensOnKeyUp = false,
      searchesOpen = false,
    } = {},
  ) {
    const root = page(`
      <div class="field">
        <label for="where">${label}</label>
        <div class="select">
          <div class="control" style="display: flex; align-items: center; height: 34px">
            <div class="shown"></div>
            <input id="where" role="combobox" aria-expanded="false" aria-autocomplete="list" style="width: 40px">
          </div>
        </div>
      </div>`);
    const input = root.querySelector('input');
    const shown = root.querySelector('.shown');
    const box = root.querySelector('.select');
    if (input === null || shown === null || box === null) throw new Error('no list');
    let asked = 0;
    input.addEventListener('input', () => {
      const wasShut = input.getAttribute('aria-expanded') !== 'true';
      box.querySelector('[role="listbox"]')?.remove();
      const menu = document.createElement('div');
      menu.id = 'where-list';
      menu.setAttribute('role', 'listbox');
      const typed = input.value.toLowerCase();
      const draw = () => {
        const found = choices.filter((each) => each.toLowerCase().includes(typed));
        menu.replaceChildren();
        for (const choice of found) {
          const option = document.createElement('div');
          option.setAttribute('role', 'option');
          option.textContent = choice;
          option.addEventListener('click', () => {
            if (ignoring) return;
            shown.textContent = choice;
            input.value = '';
            input.setAttribute('aria-expanded', 'false');
            menu.remove();
          });
          menu.append(option);
        }
        if (found.length === 0 && loading > 0) menu.innerHTML = NO_OPTIONS;
      };
      box.append(menu);
      input.setAttribute('aria-controls', 'where-list');
      input.setAttribute('aria-expanded', 'true');
      if (loading === 0) {
        draw();
        return;
      }
      if (searchesOpen && wasShut && typed !== '') {
        menu.innerHTML = NO_OPTIONS;
        return;
      }
      menu.innerHTML = LOADING;
      const ask = (asked += 1);
      setTimeout(() => {
        if (ask === asked && menu.isConnected) draw();
      }, loading);
    });
    input.addEventListener('blur', () => {
      input.value = '';
      input.setAttribute('aria-expanded', 'false');
      box.querySelector('[role="listbox"]')?.remove();
    });
    // From the keyboard, as lists written to the ARIA pattern are: the down arrow opens it with
    // every option, and Escape shuts it.
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') input.dispatchEvent(new Event('input'));
      if (event.key === 'Escape' && !opensOnKeyUp) {
        input.setAttribute('aria-expanded', 'false');
        box.querySelector('[role="listbox"]')?.remove();
      }
    });
    if (opensOnKeyUp) {
      input.addEventListener('keyup', () => input.dispatchEvent(new Event('input')));
    }
    return root;
  }

  /**
   * A field in a tab that isn't the focused window, as the form's is when the person pressed Fill
   * in the side panel: the browser takes focus off it without a blur event.
   */
  const noBlurOnLeaving = (input: HTMLElement) =>
    vi.spyOn(input, 'blur').mockImplementation(() => undefined);

  /**
   * A list that stays open after a choice, as one that lets several be picked does, or one that
   * shuts only when its field is left. It keeps the choice in its field. With `marking`, the
   * option chosen is marked as selected; without, the list gives no sign at all until it's left.
   */
  function stayOpenList(countries: readonly string[], marking: boolean) {
    const root = page(`
      <label for="where">Country of residence</label>
      <input id="where" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="where-list">
      <ul id="where-list" role="listbox"></ul>`);
    const input = root.querySelector('input');
    const menu = root.querySelector('ul');
    if (input === null || menu === null) throw new Error('no list');
    let chosen = '';
    input.addEventListener('input', () => {
      menu.replaceChildren();
      const typed = input.value.toLowerCase();
      for (const country of countries.filter((each) => each.toLowerCase().includes(typed))) {
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.textContent = country;
        option.addEventListener('click', () => {
          chosen = country;
          if (marking) option.setAttribute('aria-selected', 'true');
        });
        menu.append(option);
      }
      input.setAttribute('aria-expanded', 'true');
    });
    input.addEventListener('blur', () => {
      // Left with a choice, it shows the choice; left with none, the typed words go.
      input.value = chosen;
      input.setAttribute('aria-expanded', 'false');
      menu.replaceChildren();
    });
    return { root, input, chosen: () => chosen };
  }

  it('chooses in a list that shows the choice beside an emptied field, and says what it shows', async () => {
    const root = besideList(['Norway', 'Sweden', 'Switzerland']);
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(root.querySelector('input')?.value).toBe('');
    expect(root.querySelector('.shown')?.textContent).toBe('Sweden');
    // Read again, it holds its choice, so it isn't filled twice.
    expect(snapshotOf(root, ids)).toMatchObject([{ value: 'Sweden' }]);
  });

  /** Whether a list shows on the page a moment after it had to load its choices. */
  const showsLater = async (root: Element) => {
    await vi.advanceTimersByTimeAsync(300);
    return {
      list: root.querySelector('[role="listbox"]') !== null,
      expanded: root.querySelector('input')?.getAttribute('aria-expanded'),
    };
  };

  it('shuts a list whose words found nothing, which shows every choice again as they come out', async () => {
    const root = besideList(['Norway', 'Sweden'], { loading: 100, opensOnKeyUp: true });
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Denmark'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(root.querySelector('input')?.value).toBe('');
    expect(await showsLater(root)).toEqual({ list: false, expanded: 'false' });
  });

  it('shuts a list it read the choices of, though a script’s Escape leaves it open and loading', async () => {
    const root = besideList(['Norway', 'Sweden'], { loading: 100, opensOnKeyUp: true });
    const { ids, field } = read(root);

    expect(await listChoices(field('Country of residence'), ids)).toMatchObject([
      { label: 'Norway' },
      { label: 'Sweden' },
    ]);
    expect(await showsLater(root)).toEqual({ list: false, expanded: 'false' });
  });

  it('shuts a list it read in a tab that isn’t the focused window, where leaving fires no blur', async () => {
    const root = besideList(['Norway', 'Sweden'], { loading: 100, opensOnKeyUp: true });
    const input = root.querySelector('input');
    if (input === null) throw new Error('no field');
    noBlurOnLeaving(input);
    const { ids, field } = read(root);

    expect(await listChoices(field('Country of residence'), ids)).toMatchObject([
      { label: 'Norway' },
      { label: 'Sweden' },
    ]);
    expect(await showsLater(root)).toEqual({ list: false, expanded: 'false' });
  });

  it('waits for a list that says it’s still looking, past the usual second and a half', async () => {
    // Greenhouse's place search took up to 2 seconds.
    const root = besideList(['Norway', 'Sweden'], { loading: 2000, opensOnKeyUp: true });
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
  });

  it('types again into a list that says it has nothing without looking, as it was shut', async () => {
    const list = { loading: 300, searchesOpen: true };
    const root = besideList(['Norway', 'Sweden', 'Switzerland'], list);
    const { ids, field } = read(root);
    const where = field('Country of residence');

    // Asked twice, as a card's search is after a run that shut it, then filled.
    for (const words of ['Sw', 'swi']) {
      expect((await lookUp(where, words, ids)).map(({ label }) => label)).toEqual(
        words === 'Sw' ? ['Sweden', 'Switzerland'] : ['Switzerland'],
      );
    }
    expect(await fill(where, text('Norway'), ids)).toEqual({ done: true, value: 'Norway' });
  });

  it('gives up on a list still looking after five seconds, and shuts it', async () => {
    const root = besideList(['Norway', 'Sweden'], { loading: 60_000, opensOnKeyUp: true });
    const { ids, field } = read(root);

    const started = Date.now();
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(Date.now() - started).toBeGreaterThanOrEqual(5000);
    expect(Date.now() - started).toBeLessThan(6500);
    expect(await showsLater(root)).toEqual({ list: false, expanded: 'false' });
  });

  /**
   * A list that takes several answers, as Greenhouse's "Race or Ethnicity (optional)" is: each
   * choice is drawn as a chip with its own control to take it out, and leaves the menu, which
   * shuts.
   */
  function chipList(choices: readonly string[]) {
    const root = page(`
      <div class="field">
        <label for="race">Race or ethnicity</label>
        <div class="control" style="display: flex; align-items: center; height: 34px">
          <div class="chips"></div>
          <input id="race" role="combobox" aria-expanded="false" style="width: 4px">
        </div>
      </div>`);
    const input = root.querySelector('input');
    const chips = root.querySelector('.chips');
    if (input === null || chips === null) throw new Error('no list');
    const chosen: string[] = [];
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown') return;
      const menu = document.createElement('div');
      menu.id = 'race-list';
      menu.setAttribute('role', 'listbox');
      for (const choice of choices.filter((each) => !chosen.includes(each))) {
        const option = document.createElement('div');
        option.setAttribute('role', 'option');
        option.textContent = choice;
        option.addEventListener('click', () => {
          chosen.push(choice);
          const chip = document.createElement('div');
          chip.className = 'select__multi-value';
          chip.style.display = 'flex';
          chip.innerHTML = `<div class="select__multi-value__label">${choice}</div>
            <div role="button" class="select__multi-value__remove"><button type="button">×</button></div>`;
          chips.append(chip);
          menu.remove();
          input.setAttribute('aria-expanded', 'false');
        });
        menu.append(option);
      }
      root.append(menu);
      input.setAttribute('aria-controls', menu.id);
      input.setAttribute('aria-expanded', 'true');
    });
    return root;
  }

  it('chooses in a list that takes several, and reads the chip it draws as the choice', async () => {
    const root = chipList(['East Asian', 'South Asian', "I don't wish to answer"]);
    const { ids, field } = read(root);
    const asked = field('Race or ethnicity');
    const declined = {
      label: "I don't wish to answer",
      value: "I don't wish to answer",
      chosen: false,
    };

    expect(await fill(asked, { kind: 'option', option: declined, sure: true }, ids)).toEqual({
      done: true,
      value: "I don't wish to answer",
    });
    expect(root.querySelectorAll('.select__multi-value')).toHaveLength(1);
  });

  /** Degrees as a Greenhouse list words them, two of them a master's. */
  const DEGREES = [
    "Associate's",
    "Bachelor's",
    'Master of Business Administration (M.B.A.)',
    "Master's",
    'Doctor of Philosophy (Ph.D.)',
    'Other',
  ];

  it('chooses a degree by its level from the list’s own choices, where its words find none', async () => {
    // "B.A." finds only the M.B.A., as on the real page.
    const root = besideList(DEGREES, { label: 'Degree', loading: 200, opensOnKeyUp: true });
    const { ids, field } = read(root);

    expect(await fill(field('Degree'), text('B.A.'), ids)).toEqual({
      done: true,
      value: "Bachelor's",
    });
    expect(root.querySelector('input')?.value).toBe('');
    expect(root.querySelector('.shown')?.textContent).toBe("Bachelor's");
  });

  it('chooses no degree that two choices share the level of, and shuts the list', async () => {
    const root = besideList(DEGREES, { label: 'Degree', loading: 200, opensOnKeyUp: true });
    const { ids, field } = read(root);

    expect(await fill(field('Degree'), text('M.A.'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(root.querySelector('input')?.value).toBe('');
    expect(root.querySelector('.shown')?.textContent).toBe('');
    expect(await showsLater(root)).toEqual({ list: false, expanded: 'false' });
  });

  it('reads a list’s choices by opening it, and leaves it shut and empty', async () => {
    const root = besideList(['Norway', 'Sweden', 'Switzerland']);
    const { ids, field } = read(root);

    expect(await listChoices(field('Country of residence'), ids)).toEqual([
      { label: 'Norway', value: 'Norway', chosen: false },
      { label: 'Sweden', value: 'Sweden', chosen: false },
      { label: 'Switzerland', value: 'Switzerland', chosen: false },
    ]);
    const input = root.querySelector('input');
    expect(input?.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(input?.value).toBe('');
    expect(root.querySelector('.shown')?.textContent).toBe('');
  });

  it('has no choices to read from a list that shows none until it’s typed in, or one that’s locked', async () => {
    const lookup = plainTypeahead(['Norway', 'Sweden']);
    const first = read(lookup);
    expect(await listChoices(first.field('Country of residence'), first.ids)).toEqual([]);
    expect(lookup.querySelector('input')?.value).toBe('');

    document.body.replaceChildren();
    const locked = besideList(['Norway', 'Sweden']);
    locked.querySelector('input')?.setAttribute('disabled', '');
    const second = read(locked);
    expect(await listChoices(second.field('Country of residence'), second.ids)).toEqual([]);
  });

  it('chooses one of a list’s choices by its words, opening the list to find it', async () => {
    const root = besideList(['Norway', 'Sweden', 'Switzerland']);
    const { ids, field } = read(root);
    const sweden: Fit = {
      kind: 'option',
      option: { label: 'Sweden', value: 'Sweden', chosen: false },
      sure: true,
    };

    expect(await fill(field('Country of residence'), sweden, ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(root.querySelector('.shown')?.textContent).toBe('Sweden');
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(0);
  });

  it('chooses nothing when no one choice says the words, and shuts the list again', async () => {
    const root = besideList(['Norway', 'Sweden']);
    const { ids, field } = read(root);
    const finland: Fit = {
      kind: 'option',
      option: { label: 'Finland', value: 'Finland', chosen: false },
      sure: true,
    };

    expect(await fill(field('Country of residence'), finland, ids)).toEqual({
      done: false,
      why: 'gone',
    });
    expect(root.querySelector('.shown')?.textContent).toBe('');
    expect(root.querySelector('input')?.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(0);
  });

  it('takes a choice in a list that stays open and marks it, and leaves the choice there', async () => {
    const { root, input, chosen } = stayOpenList(['Norway', 'Sweden'], true);
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(chosen()).toBe('Sweden');
    // Not wiped: the field still holds what was chosen. And the mark was sign enough: the field
    // wasn't left to find out, so the list is still open, as the person would find it.
    expect(input.value).toBe('Sweden');
    expect(input.getAttribute('aria-expanded')).toBe('true');
  });

  it('with a list that gives no sign until it’s left, moves on as a person would and keeps the choice', async () => {
    const { root, input, chosen } = stayOpenList(['Norway', 'Sweden'], false);
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(chosen()).toBe('Sweden');
    expect(input.value).toBe('Sweden');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps a choice in a list that gives no sign until it’s left, in a tab that isn’t focused', async () => {
    const { root, input, chosen } = stayOpenList(['Norway', 'Sweden'], false);
    noBlurOnLeaving(input);
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(chosen()).toBe('Sweden');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('says a press the list ignored filled nothing: left, the list throws the typed words away', async () => {
    const root = besideList(['Norway', 'Sweden'], { ignoring: true });
    const { ids, field } = read(root);

    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(root.querySelector('input')?.value).toBe('');
    expect(root.querySelector('.shown')?.textContent).toBe('');
  });

  it('says a press the list ignored filled nothing, though it still shows an earlier choice', async () => {
    const root = besideList(['Norway', 'Sweden'], { ignoring: true });
    const shown = root.querySelector('.shown');
    if (shown !== null) shown.textContent = 'Norway';
    const { ids, field } = read(root);
    const sweden: Fit = {
      kind: 'option',
      option: { label: 'Sweden', value: 'Sweden', chosen: false },
      sure: true,
    };

    expect(await fill(field('Country of residence'), sweden, ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(shown?.textContent).toBe('Norway');
  });

  it('finds the list on a wrapper that is the combobox, as ARIA 1.1 writes one', async () => {
    const root = page(`
      <span id="where-label">Country of residence</span>
      <div role="combobox" aria-labelledby="where-label" aria-owns="where-list" aria-expanded="false">
        <input aria-autocomplete="list">
      </div>
      <ul id="where-list" role="listbox"></ul>`);
    const input = root.querySelector('input');
    const list = root.querySelector('ul');
    if (input === null || list === null) throw new Error('no typeahead');
    input.addEventListener('input', () => {
      list.replaceChildren();
      for (const country of ['Norway', 'Sweden'].filter((each) => each.includes(input.value))) {
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.textContent = country;
        option.addEventListener('click', () => {
          input.value = country;
        });
        list.append(option);
      }
    });
    const { ids, field } = read(root);
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: true,
      value: 'Sweden',
    });
    // Its input disabled, the person couldn't type in it either.
    input.value = '';
    input.disabled = true;
    expect(await fill(field('Country of residence'), text('Sweden'), ids)).toEqual({
      done: false,
      why: 'locked',
    });
  });

  it('chooses in fillfree’s own React Aria combo box, so its choice is made', async () => {
    const picked = vi.fn();
    const host = page('');
    const root = createRoot(host);
    root.render(
      createElement(ComboBox, {
        label: 'Country',
        options: [
          { id: 'NO', label: 'Norway' },
          { id: 'SE', label: 'Sweden' },
        ],
        onChange: picked,
      }),
    );
    await expect.poll(() => host.querySelector('input')).not.toBeNull();
    const { ids, field } = read(host);
    expect(await fill(field('Country'), text('Sweden'), ids)).toMatchObject({ done: true });
    expect(picked).toHaveBeenCalledWith('SE');
    root.unmount();
  });
});
