import { afterEach, describe, expect, it } from 'vitest';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { empty } from './empty';
import { tick, TICKED } from './tick';

/* A box ticked on a real page as a person ticks one, and unticked again by an undo. */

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

const box = (root: Element, name: string) => {
  const found = root.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (found === null) throw new Error(`no box "${name}"`);
  return found;
};

/** A group's options by their words, as a card hands back the ones the person ticked. */
const named = (of: Field, ...labels: string[]) =>
  labels.map((label) => {
    const found = of.options.find((each) => each.label === label);
    if (found === undefined) throw new Error(`no box "${label}"`);
    return found;
  });

const CONSENT = 'I agree to the privacy notice';
const TOOLS = `
  <fieldset><legend>Which of these have you used?</legend>
    <label><input type="checkbox" name="radar"> Radar</label>
    <label><input type="checkbox" name="sonar"> Sonar</label>
    <label><input type="checkbox" name="charts"> Paper charts</label>
  </fieldset>`;
const USED = 'Which of these have you used?';

describe('ticking a box', () => {
  it('ticks a lone box with a click, so the page’s own code hears of it', async () => {
    const root = page(`<label><input type="checkbox" name="agree"> ${CONSENT}</label>`);
    const heard: string[] = [];
    for (const kind of ['click', 'input', 'change']) {
      box(root, 'agree').addEventListener(kind, () => heard.push(kind));
    }
    const { ids, field } = read(root);

    expect(await tick(field(CONSENT), undefined, ids)).toEqual({ done: true, value: TICKED });

    expect(box(root, 'agree').checked).toBe(true);
    expect(heard).toEqual(['click', 'input', 'change']);
    expect(read(root, ids).field(CONSENT).value).toBe(true);
  });

  it('ticks a site’s own switch, which says it’s on a moment after the press', async () => {
    const root = page(`<span id="l">Email me about other jobs</span>
      <button type="button" role="switch" aria-checked="false" aria-labelledby="l"></button>`);
    const own = root.querySelector('button');
    own?.addEventListener('click', () => {
      setTimeout(() => {
        own.setAttribute('aria-checked', 'true');
      }, 80);
    });
    const { ids, field } = read(root);

    expect(await tick(field('Email me about other jobs'), undefined, ids)).toEqual({
      done: true,
      value: TICKED,
    });
    expect(own?.getAttribute('aria-checked')).toBe('true');
  });

  it('says it was refused where the page puts the box back, and that a locked one is locked', async () => {
    const root = page(`
      <label><input type="checkbox" name="agree"> ${CONSENT}</label>
      <label><input type="checkbox" name="terms" disabled> I accept the terms</label>`);
    // A page that keeps its own record of the answer, and doesn't take this one.
    box(root, 'agree').addEventListener('change', (event) => {
      setTimeout(() => {
        (event.target as HTMLInputElement).checked = false;
      }, 10);
    });
    const { ids, field } = read(root);

    expect(await tick(field(CONSENT), undefined, ids)).toEqual({ done: false, why: 'refused' });
    expect(box(root, 'agree').checked).toBe(false);
    expect(await tick(field('I accept the terms'), undefined, ids)).toEqual({
      done: false,
      why: 'locked',
    });
    expect(box(root, 'terms').checked).toBe(false);
  });

  it('ticks the named boxes of a group and no other, and says which', async () => {
    const root = page(TOOLS);
    const { ids, field } = read(root);

    const result = await tick(field(USED), named(field(USED), 'Radar', 'Paper charts'), ids);

    expect(result).toEqual({ done: true, value: 'Radar\nPaper charts' });
    expect(['radar', 'sonar', 'charts'].map((name) => box(root, name).checked)).toEqual([
      true,
      false,
      true,
    ]);
    expect(read(root, ids).field(USED).value).toEqual(['Radar', 'Paper charts']);
  });

  it('says what a group holds as the page orders it, each box once, so an undo finds it as it was left', async () => {
    const root = page(TOOLS);
    let pressed = 0;
    box(root, 'radar').addEventListener('click', () => (pressed += 1));
    const { ids, field } = read(root);

    // Asked for out of the page's order, and one box twice.
    const result = await tick(
      field(USED),
      named(field(USED), 'Paper charts', 'Radar', 'Radar'),
      ids,
    );

    expect(result).toEqual({ done: true, value: 'Radar\nPaper charts' });
    expect(pressed).toBe(1);
    expect(await empty(read(root, ids).field(USED), 'Radar\nPaper charts', ids)).toEqual({
      done: true,
    });
    expect(root.querySelectorAll('input:checked')).toHaveLength(0);
  });

  it('ticks nothing of a group where a box named isn’t one of its own', async () => {
    const root = page(`${TOOLS}
      <fieldset><legend>Which shifts can you work?</legend>
        <label><input type="checkbox" name="days"> Days</label>
        <label><input type="checkbox" name="nights"> Nights</label>
      </fieldset>`);
    const { ids, field } = read(root);
    const shifts = field('Which shifts can you work?');

    const result = await tick(
      field(USED),
      [...named(field(USED), 'Radar'), ...named(shifts, 'Days')],
      ids,
    );

    expect(result).toEqual({ done: false, why: 'gone' });
    expect(root.querySelectorAll('input:checked')).toHaveLength(0);
  });

  it('ticks all of a group’s named boxes or none: one the page won’t take unticks the rest', async () => {
    const root = page(TOOLS);
    // A group that allows two at most: a third is put back.
    root.querySelector('fieldset')?.addEventListener('change', (event) => {
      const ticked = root.querySelectorAll('input:checked').length;
      if (ticked > 2) (event.target as HTMLInputElement).checked = false;
    });
    const { ids, field } = read(root);

    const result = await tick(
      field(USED),
      named(field(USED), 'Radar', 'Sonar', 'Paper charts'),
      ids,
    );

    expect(result).toEqual({ done: false, why: 'refused' });
    expect(root.querySelectorAll('input:checked')).toHaveLength(0);
  });
});

describe('taking a tick back', () => {
  it('unticks a lone box fillfree ticked, and leaves one the person has unticked and ticked again as theirs', async () => {
    const root = page(`
      <label><input type="checkbox" name="agree"> ${CONSENT}</label>
      <label><input type="checkbox" name="news"> Send me news</label>`);
    const { ids, field } = read(root);
    await tick(field(CONSENT), undefined, ids);

    expect(await empty(read(root, ids).field(CONSENT), TICKED, ids)).toEqual({ done: true });
    expect(box(root, 'agree').checked).toBe(false);

    // Not ticked any more, or never said to hold a tick of fillfree's: nothing of its to take out.
    expect(await empty(read(root, ids).field(CONSENT), TICKED, ids)).toEqual({
      done: false,
      why: 'changed',
    });
    box(root, 'news').click();
    expect(await empty(read(root, ids).field('Send me news'), 'on', ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(box(root, 'news').checked).toBe(true);
  });

  it('unticks the boxes of a group it ticked, and none where the person has ticked another since', async () => {
    const root = page(TOOLS);
    const { ids, field } = read(root);
    const { value } = (await tick(field(USED), named(field(USED), 'Radar', 'Sonar'), ids)) as {
      value: string;
    };

    box(root, 'charts').click();
    expect(await empty(read(root, ids).field(USED), value, ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(root.querySelectorAll('input:checked')).toHaveLength(3);

    box(root, 'charts').click();
    expect(await empty(read(root, ids).field(USED), value, ids)).toEqual({ done: true });
    expect(root.querySelectorAll('input:checked')).toHaveLength(0);
  });
});
