import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { glideRows } from './glide-rows';

/* The side panel's column, its rows moved by a press (DESIGN.md section 5.4). */

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.replaceChildren();
  scrollTo(0, 0);
});

/** A row `tall` pixels high, named `name`. */
function row(name: string, tall: number, attributes: Record<string, string> = {}) {
  const made = document.createElement('div');
  made.id = name;
  made.style.height = `${String(tall)}px`;
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
}

/** A row that holds `rows`, as a view of the panel does. */
function view(name: string, rows: Element[], attributes: Record<string, string> = {}) {
  const made = row(name, 0, { 'data-glide-rows': '', ...attributes });
  made.style.height = 'auto';
  made.append(...rows);
  return made;
}

/** A column of `rows`, not watched yet. */
function drawnColumn(...rows: Element[]) {
  const made = document.createElement('div');
  made.setAttribute('data-glide-rows', '');
  made.style.width = '300px';
  made.append(...rows);
  document.body.append(made);
  return made;
}

/** A column of `rows`, watched. */
function column(...rows: Element[]) {
  const made = drawnColumn(...rows);
  stop = glideRows(made);
  return made;
}

const at = (name: string) => {
  const found = document.getElementById(name);
  if (found === null) throw new Error(`No row "${name}"`);
  return found;
};

const press = (on: Element = document.body) => {
  on.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
};

/** The next frame, by when a change has been seen, before it's drawn. */
const drawn = () =>
  new Promise<void>((done) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        done();
      });
    });
  });

/** What a row's one move starts from, as the browser gives it; undefined where it's still. */
function startOf(name: string) {
  const [first] = (at(name).getAnimations()[0]?.effect as KeyframeEffect | undefined)
    ?.getKeyframes()
    .map(({ transform, opacity, clipPath }) => ({ transform, opacity, clipPath })) ?? [undefined];
  return first;
}
const delayOf = (name: string) => at(name).getAnimations()[0]?.effect?.getTiming().delay;

const down = (px: number) => ({
  transform: `translate(0px, ${String(px)}px)`,
  opacity: undefined,
  clipPath: undefined,
});

describe('the panel’s rows', () => {
  it('go to their new places as one over them grows, which opens to its new foot over them', async () => {
    await withMotion();
    column(row('head', 20), row('card', 50), row('log', 30));

    press();
    at('card').style.height = '90px';
    await drawn();

    expect(startOf('log')).toEqual(down(-40));
    expect(startOf('card')).toEqual({
      transform: undefined,
      opacity: undefined,
      clipPath: 'inset(-4px -4px 40px)',
    });
    expect(startOf('head')).toBeUndefined();
  });

  it('come up as one over them shrinks, which has nothing to open', async () => {
    await withMotion();
    column(row('card', 90), row('log', 30));

    press();
    at('card').style.height = '50px';
    await drawn();

    expect(startOf('log')).toEqual(down(40));
    expect(startOf('card')).toBeUndefined();
  });

  it('go on from where they’re drawn as another change comes', async () => {
    await withMotion();
    column(row('card', 50), row('log', 30));
    press();
    at('card').style.height = '90px';
    await drawn();
    const [move] = at('log').getAnimations();
    move?.pause();
    if (move !== undefined) move.currentTime = 100;
    const before = at('log').getBoundingClientRect().top;

    at('card').style.height = '130px';
    await drawn();

    expect(at('log').getAnimations()).toHaveLength(1);
    const [next] = at('log').getAnimations();
    next?.pause();
    if (next !== undefined) next.currentTime = 0;
    expect(at('log').getBoundingClientRect().top).toBeCloseTo(before, 0);
  });

  it('come in from the right where they take another’s place, and from the left going back', async () => {
    await withMotion();
    const all = column(row('state', 60), row('search', 30));

    press();
    at('state').replaceWith(row('saved', 100, { 'data-depth': '1' }));
    await drawn();
    // Taller than what it replaced, it opens as what's under it goes down.
    expect(startOf('saved')).toEqual({
      transform: 'translateX(12px)',
      opacity: '0.4',
      clipPath: 'inset(-4px -4px 40px)',
    });
    expect(startOf('search')).toEqual(down(-40));

    for (const animation of document.getAnimations()) animation.finish();
    press();
    all.firstElementChild?.replaceWith(row('back', 60));
    await drawn();
    expect(startOf('back')).toEqual({
      transform: 'translateX(-12px)',
      opacity: '0.4',
      clipPath: undefined,
    });
  });

  it('fade up into empty room, once the rows in their way have left it', async () => {
    await withMotion();
    const all = column(row('head', 20), row('log', 30));

    press();
    at('head').after(row('card', 50));
    all.append(row('foot', 30));
    await drawn();

    const up = { transform: 'translateY(4px)', opacity: '0', clipPath: undefined };
    expect(startOf('card')).toEqual(up);
    expect(delayOf('card')).toBe(120);
    expect(startOf('foot')).toEqual(up);
    expect(delayOf('foot')).toBe(0);
  });

  it('stay where both views have them, while the rest of the new view comes in', async () => {
    await withMotion();
    column(
      view(
        'run',
        [
          row('run-job', 40, { 'data-glide': 'job' }),
          row('run-said', 100),
          row('run-steps', 60, { 'data-glide': 'steps' }),
        ],
        { 'data-depth': '1' },
      ),
    );

    press();
    at('run').replaceWith(
      view('form', [
        row('job', 40, { 'data-glide': 'job' }),
        row('said', 20),
        row('steps', 60, { 'data-glide': 'steps' }),
        row('card', 200),
      ]),
    );
    await drawn();

    expect(startOf('form')).toBeUndefined();
    expect(startOf('job')).toBeUndefined();
    expect(startOf('steps')).toEqual(down(80));
    // Its line is clear of the steps on their way up; the card waits for them to pass.
    const back = { transform: 'translateX(-12px)', clipPath: undefined };
    expect(startOf('said')).toEqual({ ...back, opacity: '0.4' });
    expect(startOf('card')).toEqual({ ...back, opacity: '0' });
    expect(delayOf('card')).toBe(120);
  });

  it('come in with the card they’re in where it takes the place of a view with no edge', async () => {
    await withMotion();
    const all = column(view('form', [row('said', 100)]));

    press();
    at('form').replaceWith(
      view('card', [row('job', 40), row('ways', 40)], { 'data-edged': '', 'data-depth': '1' }),
    );
    await drawn();
    expect(startOf('card')).toEqual({
      transform: 'translateX(12px)',
      opacity: '0.4',
      clipPath: undefined,
    });
    expect([startOf('job'), startOf('ways')]).toEqual([undefined, undefined]);

    // Another such card in its place has its ground there already, so only what's on it comes in.
    for (const animation of document.getAnimations()) animation.finish();
    press();
    all.firstElementChild?.replaceWith(
      view('next', [row('name', 40), row('more', 40)], { 'data-edged': '', 'data-depth': '2' }),
    );
    await drawn();
    expect(startOf('next')).toBeUndefined();
    expect(startOf('name')).toEqual({
      transform: 'translateX(12px)',
      opacity: '0.4',
      clipPath: undefined,
    });
  });

  it('come whole, and are read by the window, where they’re pinned to its edge', async () => {
    await withMotion();
    await page.viewport(300, 400);
    const pinned = { 'data-pinned': '' };
    const all = column(row('long', 900));
    press();
    all.append(row('way-on', 50, pinned));
    at('way-on').style.cssText += 'position: sticky; bottom: 0;';
    await drawn();
    expect(startOf('way-on')).toBeUndefined();

    // On the window's edge still, though the press scrolls the column under it, as focus does.
    press();
    scrollTo(0, 200);
    at('long').style.height = '950px';
    await drawn();
    expect(startOf('way-on')).toBeUndefined();
  });

  it('leave a row that brings itself in to do so', async () => {
    await withMotion();
    column(row('head', 20), row('log', 30));

    press();
    const card = row('card', 50);
    at('head').after(card);
    const own = card.animate([{ opacity: 0 }, { opacity: 1 }], 300);
    await drawn();

    expect(card.getAnimations()).toEqual([own]);
  });

  it('are still with no press before, and as they type', async () => {
    await withMotion();
    column(row('card', 50), row('log', 30));

    at('card').style.height = '60px';
    await drawn();
    expect(startOf('log')).toBeUndefined();

    const box = document.createElement('textarea');
    at('card').append(box);
    press();
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    at('card').style.height = '70px';
    await drawn();
    expect(startOf('log')).toBeUndefined();

    // Enter in a box sends it, as a press does, and Escape leaves it.
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    at('card').style.height = '90px';
    await drawn();
    expect(startOf('log')).toEqual(down(-20));
    for (const each of document.getAnimations()) each.finish();
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    at('card').style.height = '60px';
    await drawn();
    expect(startOf('log')).toEqual(down(30));
  });

  it('move at a key that ticks a box or picks a choice, as at a click on it', async () => {
    await withMotion();
    column(row('card', 50), row('log', 30));
    let tall = 50;
    for (const type of ['checkbox', 'radio']) {
      const box = document.createElement('input');
      box.type = type;
      at('card').append(box);
      box.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      tall += 20;
      at('card').style.height = `${String(tall)}px`;
      await drawn();
      expect(startOf('log'), type).toEqual(down(-20));
      for (const each of document.getAnimations()) each.finish();
    }
  });

  it('are still as the panel is made wider or narrower', async () => {
    await withMotion();
    const all = column(row('card', 50), row('log', 30));

    press();
    all.style.width = '200px';
    at('card').style.height = '90px';
    await drawn();

    expect(document.getAnimations()).toEqual([]);
  });

  it('open one with an edge of its own to its new foot, though it holds rows', async () => {
    await withMotion();
    column(
      view('card', [row('question', 20), row('box', 50)], { 'data-edged': '' }),
      row('ways', 30),
    );

    press();
    at('box').style.height = '90px';
    await drawn();

    expect(startOf('ways')).toEqual(down(-40));
    expect(startOf('card')?.clipPath).toBe('inset(-4px -4px 40px)');
  });

  it('are whole as they ride down with the row they’re in', async () => {
    await withMotion();
    column(
      view('contact', [row('line', 40)]),
      view('roles', [row('one', 60), row('two', 60)]),
      row('ways', 30),
    );

    press();
    at('line').style.height = '70px';
    await drawn();

    expect(startOf('roles')).toEqual(down(-30));
    expect(startOf('one')).toBeUndefined();
    expect(startOf('two')).toBeUndefined();
    expect(startOf('line')?.clipPath).toBe('inset(-4px -4px 30px)');
  });

  it('take the edge drawn round them to its new foot with them, down and up', async () => {
    await withMotion();
    const look = document.createElement('style');
    look.textContent = `#card { position: relative }
      #card::before { position: absolute; inset: 0; content: '' }`;
    document.body.append(look);
    column(
      view('card', [row('question', 20), row('box', 50)], { 'data-edged': '' }),
      row('ways', 30),
    );
    /** How far short of the card's foot its edge is drawn from. */
    const edgeFrom = () => {
      const moves = at('card')
        .getAnimations({ subtree: true })
        .map(({ effect }) => effect as KeyframeEffect)
        .filter(({ pseudoElement }) => pseudoElement === '::before');
      expect(moves).toHaveLength(1);
      return moves[0]?.getKeyframes().map((each) => each['bottom']);
    };

    press();
    at('box').style.height = '90px';
    await drawn();
    expect(edgeFrom()).toEqual(['40px', '0px']);

    for (const each of document.getAnimations()) each.finish();
    press();
    at('box').style.height = '30px';
    await drawn();
    expect(edgeFrom()).toEqual(['-60px', '0px']);
  });

  it('take longer where what opens is tall', async () => {
    await withMotion();
    const all = drawnColumn(row('card', 50), row('log', 30));
    stop = glideRows(all, { pace: 'slow' });

    press();
    at('card').style.height = '400px';
    await drawn();

    expect(at('log').getAnimations()[0]?.effect?.getTiming().duration).toBe(320);
  });

  it('keep the column as tall as it was till they’re in place, where it’s asked to', async () => {
    await withMotion();
    const all = drawnColumn(row('card', 90), row('log', 30));
    stop = glideRows(all, { keepsHeight: true });

    press();
    at('card').style.height = '50px';
    await drawn();
    expect(all.offsetHeight).toBe(120);

    for (const each of at('log').getAnimations()) each.finish();
    await expect.poll(() => all.offsetHeight).toBe(80);
  });

  it('are in their places at once with reduced motion', async () => {
    const all = column(row('state', 60), row('search', 30));

    press();
    at('state').replaceWith(row('saved', 100));
    all.append(row('foot', 30));
    await drawn();

    expect(document.getAnimations()).toEqual([]);
  });
});
