import { afterEach, describe, expect, it } from 'vitest';
import { snapshotOf } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { marksOn } from './marks';

/* The fields a run left for the person, marked in fillfree's layer on a real page. */

afterEach(() => {
  document.body.replaceChildren();
  window.scrollTo(0, 0);
});

const frame = () =>
  new Promise<void>((done) => {
    requestAnimationFrame(() => {
      done();
    });
  });

/** A form of three made-up questions, read as a run reads it. */
function form(more = '') {
  document.body.innerHTML = `
    <form>
      <label>First name <input name="first"></label>
      <label>Cover note <textarea name="note"></textarea></label>
      <label>Shirt size <select name="size"><option></option><option>M</option></select></label>
    </form>${more}`;
  const ids = new ElementIds();
  const fields = snapshotOf(document, ids);
  const idOf = (label: string) => fields.find((field) => field.label === label)?.id ?? '';
  const boxOf = (name: string) => {
    const field = document.querySelector(`[name="${name}"]`);
    if (field === null) throw new Error(`No field ${name}`);
    return field.getBoundingClientRect();
  };
  return { ids, idOf, boxOf };
}

describe('marking the fields a run left for the person', () => {
  it('rings each field named, a pixel out, in one bare div at the end of the page', () => {
    const { ids, idOf, boxOf } = form();
    const marks = marksOn(document, ids, 'jobs.example.com');

    expect(marks.show([idOf('Cover note'), idOf('Shirt size')])).toBe(2);

    const host = document.body.lastElementChild;
    expect([host?.tagName, host?.attributes.length, host?.shadowRoot]).toEqual(['DIV', 0, null]);
    const [note, size] = marks.boxes();
    const around = (field: DOMRect) => ({
      left: field.left - 1,
      top: field.top - 1,
      width: field.width + 2,
      height: field.height + 2,
    });
    expect(note?.toJSON()).toMatchObject(around(boxOf('note')));
    expect(size?.toJSON()).toMatchObject(around(boxOf('size')));
  });

  it('follows its field as the page scrolls', async () => {
    const { ids, idOf, boxOf } = form('<div style="height: 3000px"></div>');
    const marks = marksOn(document, ids, 'jobs.example.com');
    marks.show([idOf('First name')]);

    window.scrollTo(0, 120);
    await frame();
    await frame();

    expect(marks.boxes()[0]?.top).toBe(boxOf('first').top - 1);
  });

  it('marks others in place of the last, and takes the layer off with the last mark', () => {
    const { ids, idOf } = form();
    const page = document.body.innerHTML;
    const marks = marksOn(document, ids, 'jobs.example.com');
    marks.show([idOf('First name'), idOf('Cover note')]);

    expect(marks.show([idOf('Shirt size')])).toBe(1);
    expect(marks.boxes()).toHaveLength(1);
    expect(marks.show([])).toBe(0);
    expect(document.body.innerHTML).toBe(page);
  });

  it('hides the ring of a field that goes while marked, and marks nothing it can’t find', async () => {
    const { ids, idOf } = form();
    const marks = marksOn(document, ids, 'jobs.example.com');
    marks.show([idOf('First name')]);

    document.querySelector('[name="first"]')?.remove();
    window.dispatchEvent(new Event('resize'));
    await frame();

    expect(marks.boxes()).toEqual([undefined]);
    // Asked again for it, or for a field never read, there's nothing to mark: the layer goes.
    expect(marks.show([idOf('First name'), 'e999'])).toBe(0);
    expect(document.body.lastElementChild?.tagName).toBe('FORM');
  });

  it('rings a group as one question, around all its choices', () => {
    document.body.innerHTML = `
      <fieldset style="border: 0; padding: 0; margin: 0">
        <legend>Have you worked on the water?</legend>
        <label style="display: block"><input type="radio" name="water" value="yes"> Yes</label>
        <label style="display: block"><input type="radio" name="water" value="no"> No</label>
      </fieldset>`;
    const ids = new ElementIds();
    const [group] = snapshotOf(document, ids);
    const marks = marksOn(document, ids, 'jobs.example.com');

    marks.show([group?.id ?? '']);

    const [yes, no] = [...document.querySelectorAll('label')].map((label) =>
      label.getBoundingClientRect(),
    );
    // Round choices with their words: six pixels out at the sides, two above and below.
    const ring = marks.boxes()[0];
    expect(ring?.top).toBe((yes?.top ?? 0) - 2);
    expect(ring?.bottom).toBe((no?.bottom ?? 0) + 2);
    expect(ring?.left).toBe(Math.min(yes?.left ?? 0, no?.left ?? 0) - 6);
  });

  it('rings the box a list is drawn in, not the typing box inside it', () => {
    document.body.innerHTML = `
      <label>Country
        <div class="drawn" style="border: 1px solid; padding: 4px; width: 300px">
          <input role="combobox" aria-expanded="false" placeholder="Select..."
            style="width: 100%; box-sizing: border-box">
        </div>
      </label>`;
    const ids = new ElementIds();
    const [country] = snapshotOf(document, ids);
    const marks = marksOn(document, ids, 'jobs.example.com');

    marks.show([country?.id ?? '']);

    const drawn = document.querySelector('.drawn')?.getBoundingClientRect();
    expect(marks.boxes()[0]?.width).toBe((drawn?.width ?? 0) + 2);
  });

  it('counts how far out a box reaches from the field, so wrappers can’t add up to a card', () => {
    // Three wrappers, each 10px above and below the last: the first is snug, the rest aren't.
    document.body.innerHTML = `
      <label for="town">Town</label>
      <div class="card" style="padding: 10px 0"><div style="padding: 10px 0">
        <div class="snug" style="padding: 10px 0"><input id="town" style="display: block; width: 100%; box-sizing: border-box"></div>
      </div></div>`;
    const ids = new ElementIds();
    const [town] = snapshotOf(document, ids);
    const marks = marksOn(document, ids, 'jobs.example.com');

    marks.show([town?.id ?? '']);

    const snug = document.querySelector('.snug')?.getBoundingClientRect();
    expect(marks.boxes()[0]?.height).toBe((snug?.height ?? 0) + 2);
  });

  it('follows its field when the page moves without a scroll, as when a message opens above', async () => {
    const { ids, idOf, boxOf } = form();
    const marks = marksOn(document, ids, 'jobs.example.com');
    marks.show([idOf('Cover note')]);
    const before = marks.boxes()[0]?.top ?? 0;

    const message = document.createElement('p');
    message.style.height = '100px';
    document.querySelector('form')?.prepend(message);
    await frame();
    await frame();

    expect(marks.boxes()[0]?.top).toBe(boxOf('note').top - 1);
    expect(marks.boxes()[0]?.top).toBeGreaterThan(before + 50);
  });

  it('rings what the agent is acting on, with a tag saying what it’s doing, beside the person’s', () => {
    const { ids, idOf, boxOf } = form('<button type="button" name="next">Next</button>');
    const marks = marksOn(document, ids, 'jobs.example.com');
    const pressed = document.querySelector('[name="next"]');
    if (pressed === null) throw new Error('No button');
    const next = ids.idOf(pressed);

    expect(marks.show([idOf('Shirt size')], { id: next, doing: 'pressing' })).toBe(2);
    const button = boxOf('next');
    expect(marks.acting()).toEqual({
      box: expect.objectContaining({
        left: button.left - 4,
        top: button.top - 4,
        width: button.width + 8,
        height: button.height + 8,
      }) as DOMRect,
      words: 'Pressing this',
      dark: false,
    });

    // Then filling a field, in place of the press, and the person's ring stays.
    expect(marks.show([idOf('Shirt size')], { id: idOf('First name'), doing: 'filling' })).toBe(2);
    expect(marks.acting()?.words).toBe('Filling this');
    expect(marks.boxes()).toHaveLength(2);

    // Nothing acted on, and nothing left to mark: the layer goes.
    expect(marks.show([])).toBe(0);
    expect(marks.acting()).toBeUndefined();
    expect([...document.body.children].map(({ tagName }) => tagName)).toEqual(['FORM', 'BUTTON']);
  });

  it('draws the agent’s ring in the lighter cobalt on a dark page, by what’s behind it', () => {
    const { ids, idOf } = form();
    document.querySelector('form')?.setAttribute('style', 'background: #15161f');
    const marks = marksOn(document, ids, 'jobs.example.com');

    marks.show([], { id: idOf('First name'), doing: 'filling' });
    expect(marks.acting()?.dark).toBe(true);

    document.querySelector('form')?.setAttribute('style', 'background: #f4f5f8');
    marks.show([], { id: idOf('First name'), doing: 'filling' });
    expect(marks.acting()?.dark).toBe(false);
  });

  it('lays a background partly see-through over what’s behind it, in whatever colour space it’s written', () => {
    const { ids, idOf } = form();
    const marks = marksOn(document, ids, 'jobs.example.com');
    const label = document.querySelector('label');
    const darkAround = (page: string, around: string) => {
      document.body.setAttribute('style', `background: ${page}`);
      label?.setAttribute('style', `background: ${around}`);
      marks.show([], { id: idOf('First name'), doing: 'filling' });
      return marks.acting()?.dark;
    };

    // A faint tint is the page's own colour under it, not black or white.
    expect(darkAround('#ffffff', 'rgba(0, 0, 0, 0.04)')).toBe(false);
    expect(darkAround('#15161f', 'rgba(255, 255, 255, 0.05)')).toBe(true);
    // Colours written in other spaces are read as the browser draws them.
    expect(darkAround('oklch(0.2 0.02 260)', 'transparent')).toBe(true);
    expect(darkAround('color(srgb 0.95 0.95 0.95)', 'transparent')).toBe(false);
    document.body.removeAttribute('style');
  });

  it('draws nothing on LinkedIn', () => {
    const { ids, idOf } = form();
    const page = document.body.innerHTML;

    expect(marksOn(document, ids, 'www.linkedin.com').show([idOf('First name')])).toBe(0);
    expect(document.body.innerHTML).toBe(page);
  });
});

describe('showing the person a field, at “Show me” (DESIGN 6)', () => {
  /** How far a field's middle is from the window's, in pixels. */
  const offMiddle = (box: DOMRect) => Math.abs(box.top + box.height / 2 - window.innerHeight / 2);

  it('scrolls it to the middle of the window and flashes its ring, again at a second press', async () => {
    const { ids, idOf, boxOf } = form(
      '<div style="height: 3000px"></div><label>Port of call <input name="port"></label>' +
        '<div style="height: 3000px"></div>',
    );
    const marks = marksOn(document, ids, 'jobs.example.com');
    marks.show([idOf('Cover note'), idOf('Port of call')]);
    expect(offMiddle(boxOf('port'))).toBeGreaterThan(1000);

    expect(marks.bring(idOf('Port of call'))).toBe(true);

    await expect.poll(() => offMiddle(boxOf('port'))).toBeLessThan(2);
    await expect.poll(() => marks.flashing()).toEqual([false, true]);
    // Pressed again before it's done, it starts over: off for a frame, then on.
    marks.bring(idOf('Port of call'));
    expect(marks.flashing()).toEqual([false, false]);
    await frame();
    expect(marks.flashing()).toEqual([false, true]);
  });

  it('scrolls to a field it hasn’t ringed, and says one gone from the page isn’t there to show', () => {
    const { ids, idOf } = form('<div style="height: 3000px"></div>');
    const marks = marksOn(document, ids, 'jobs.example.com');
    const note = idOf('Cover note');
    window.scrollTo(0, 2000);

    expect(marks.bring(idOf('Shirt size'))).toBe(true);
    document.querySelector('textarea')?.remove();
    expect(marks.bring(note)).toBe(false);
    expect(marks.bring('e404')).toBe(false);
  });

  it('shows nothing on LinkedIn', () => {
    const { ids, idOf } = form('<div style="height: 3000px"></div>');
    window.scrollTo(0, 2000);

    expect(marksOn(document, ids, 'www.linkedin.com').bring(idOf('First name'))).toBe(false);
    expect(window.scrollY).toBe(2000);
  });
});

describe('ringing the way on once every card is done (DESIGN 7)', () => {
  const offMiddle = (box: DOMRect) => Math.abs(box.top + box.height / 2 - window.innerHeight / 2);

  /** A made-up form with its way on far down the page, read as a run reads it. */
  function sending(button = '<button type="submit">Send it</button>') {
    document.body.innerHTML = `
      <form>
        <label>First name <input name="first"></label>
        <div style="height: 3000px"></div>
        ${button}
      </form>
      <div style="height: 3000px"></div>`;
    const ids = new ElementIds();
    snapshotOf(document, ids);
    const way = document.querySelector('button');
    if (way === null) throw new Error('No button');
    return { ids, box: () => way.getBoundingClientRect() };
  }

  it('rings it as theirs to press, saying so, and brings it to the middle the first time only', async () => {
    const { ids, box } = sending();
    const marks = marksOn(document, ids, 'jobs.example.com');
    expect(offMiddle(box())).toBeGreaterThan(1000);

    expect(marks.show([], undefined, true)).toBe(1);

    await expect.poll(() => offMiddle(box())).toBeLessThan(2);
    const button = box();
    expect(marks.onward()).toEqual({
      box: expect.objectContaining({
        left: button.left - 4,
        top: button.top - 4,
        width: button.width + 8,
        height: button.height + 8,
      }) as DOMRect,
      words: 'Your turn',
    });
    await expect.poll(() => marks.flashing()).toEqual([true]);

    // Asked again as they scroll away, it stays where they put it.
    window.scrollTo(0, 0);
    expect(marks.show([], undefined, true)).toBe(1);
    await frame();
    expect(window.scrollY).toBe(0);

    // Not asked for, it goes with the layer.
    expect(marks.show([])).toBe(0);
    expect(marks.onward()).toBeUndefined();
    expect([...document.body.children].map(({ tagName }) => tagName)).toEqual(['FORM', 'DIV']);
  });

  it('rings a form’s next step where it has no submit', () => {
    const { ids } = sending('<button type="button">Next</button>');
    const marks = marksOn(document, ids, 'jobs.example.com');

    expect(marks.show([], undefined, true)).toBe(1);
    expect(marks.onward()?.words).toBe('Your turn');
  });

  it('rings nothing and moves nothing where the submit can’t be pressed, or there’s none', () => {
    const { ids } = sending('<button type="submit" disabled>Send it</button>');
    const marks = marksOn(document, ids, 'jobs.example.com');

    expect(marks.show([], undefined, true)).toBe(0);
    expect(marks.onward()).toBeUndefined();
    expect(window.scrollY).toBe(0);

    const none = sending('<button type="button">Add another</button>');
    expect(marksOn(document, none.ids, 'jobs.example.com').show([], undefined, true)).toBe(0);
    expect(window.scrollY).toBe(0);
  });
});
