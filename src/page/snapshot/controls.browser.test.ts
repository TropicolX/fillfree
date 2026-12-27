import { afterEach, describe, expect, it } from 'vitest';
import { controlsOf } from './controls';
import { ElementIds } from './ids';

/* The controls a person can see on a page, read in a real browser. */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

/** What each control found is called in the fixture: its name, or its id, or its role. */
const named = (root: Element) =>
  controlsOf(root, new ElementIds()).map(
    ({ element }) =>
      element.getAttribute('name') ?? element.getAttribute('id') ?? element.getAttribute('role'),
  );

afterEach(() => {
  document.body.replaceChildren();
});

describe('finding the controls on a page', () => {
  it('lists the controls a person can see, in the order they see them', () => {
    const root = page(`
      <form>
        <input type="hidden" name="token" value="x">
        <label>First name <input name="first"></label>
        <select name="country"><option>Ghana</option></select>
        <textarea name="why"></textarea>
        <label><input type="checkbox" name="agree"> I agree</label>
        <fieldset><legend>Work</legend>
          <label><input type="radio" name="work" id="work-yes"> Yes</label>
          <label><input type="radio" name="work" id="work-no"> No</label>
        </fieldset>
        <input type="file" name="resume">
        <div contenteditable="true" id="notes"><p>Some <b>words</b></p></div>
        <div role="switch" aria-checked="false" id="alerts" tabindex="0">Alerts</div>
        <button type="submit">Send</button>
        <input type="submit" name="send">
      </form>`);

    expect(named(root)).toEqual([
      'first',
      'country',
      'why',
      'agree',
      'work',
      'work',
      'resume',
      'notes',
      'alerts',
    ]);
  });

  it('skips the controls a person can’t see, as a honeypot is hidden', () => {
    const root = page(`
      <input name="shown">
      <input name="none" style="display: none">
      <input name="invisible" style="visibility: hidden">
      <input name="clear" style="opacity: 0">
      <div style="opacity: 0"><input name="in-clear"></div>
      <input name="off-page" style="position: absolute; left: -9999px">
      <input name="tiny" style="position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0)">
      <input name="clipped" style="clip-path: inset(50%)">
      <div style="height: 0; overflow: hidden"><input name="in-nothing"></div>
      <div aria-hidden="true"><input name="unheard" tabindex="-1"></div>
      <div inert><input name="inert"></div>
      <details><summary>More</summary><input name="folded"></details>
      <div style="position: absolute; clip: rect(0 0 0 0)"><label>Leave this blank <input name="in-clip"></label></div>
      <div style="clip-path: inset(50%)"><input name="in-clip-path"></div>
      <input name="inset-all" style="clip-path: inset(100%)">
      <input name="circle" style="clip-path: circle(0)">
      <input name="polygon" style="clip-path: polygon(0 0, 0 0, 0 0)">
      <input name="rounded" style="clip-path: inset(0 round 8px)">
      <div style="clip-path: circle(50%)"><input name="in-circle"></div>`);

    expect(named(root)).toEqual(['shown', 'rounded', 'in-circle']);
  });

  it('counts a control a person scrolls to, in a box that scrolls inside one that hides its overflow', () => {
    const root = page(`
      <div style="height: 200px; overflow: hidden">
        <div style="height: 200px; overflow: auto">
          <div style="height: 600px"></div>
          <input name="far-down">
        </div>
      </div>`);

    expect(named(root)).toEqual(['far-down']);
  });

  it('counts a control a person acts on through a stand-in they can see', () => {
    const root = page(`
      <label><input type="checkbox" name="styled" style="opacity: 0; position: absolute"> Styled box</label>
      <input type="radio" name="hidden-radio" id="r1" style="display: none"><label for="r1">Pick me</label>
      <div class="dropzone">Drop a file <input type="file" name="drop" style="display: none"></div>
      <div class="picker"><input role="combobox" name="city" style="opacity: 0"><span>Accra</span></div>
      <input type="checkbox" name="trap" style="display: none">`);

    expect(named(root)).toEqual(['styled', 'hidden-radio', 'drop', 'city']);
  });

  it('reads open shadow roots where they render, through their slots', () => {
    const root = page(
      `<input name="before"><x-card><input name="slotted"><input name="unslotted" slot="nowhere"></x-card><input name="after">`,
    );
    const card = root.querySelector('x-card');
    const shadow = card?.attachShadow({ mode: 'open' });
    if (shadow) shadow.innerHTML = '<input name="inside"><slot></slot><input name="last-inside">';

    expect(named(root)).toEqual(['before', 'inside', 'slotted', 'last-inside', 'after']);
  });

  it('lists one control for a widget built around another', () => {
    const root = page(`
      <div role="combobox" aria-expanded="false" id="school"><input aria-autocomplete="list"></div>
      <div role="radio" aria-checked="false" id="choice" tabindex="0">One</div>`);

    expect(named(root)).toEqual(['school', 'choice']);
  });

  it('leaves out a dropdown’s open list, and the box that searches it', () => {
    const list = (id: string) =>
      `<ul role="listbox" id="${id}-list"><li role="option" id="${id}-0">Fjordvik</li></ul>`;
    const root = page(`
      <input name="harbour" role="combobox" readonly aria-controls="harbour-list">
      <div><input type="search" name="search" aria-activedescendant="harbour-0">${list('harbour')}</div>
      <input name="town" role="combobox" aria-owns="other town-list" aria-activedescendant="town-0">
      ${list('town')}
      <button type="button" name="pier" aria-haspopup="listbox" aria-controls="pier-list">Pier 4</button>
      ${list('pier')}
    `);

    expect(named(root)).toEqual(['harbour', 'town', 'pier']);
  });

  it('keeps a list that’s always there, and the box that narrows it', () => {
    const root = page(`
      <input type="search" name="narrow" aria-controls="ports" aria-activedescendant="ports-0">
      <ul role="listbox" id="ports"><li role="option" id="ports-0">Fjordvik</li></ul>
      <input name="on-nothing" aria-activedescendant="gone">
    `);

    expect(named(root)).toEqual(['narrow', 'ports', 'on-nothing']);
  });
});

describe('naming the controls', () => {
  it('gives each one an ID that stays off the page and is the same on every read', () => {
    const root = page('<input name="a"><input name="b">');
    const ids = new ElementIds();
    const changes: MutationRecord[] = [];
    const watching = new MutationObserver((records) => changes.push(...records));
    watching.observe(document, { subtree: true, attributes: true, childList: true });

    const first = controlsOf(root, ids).map(({ id }) => id);
    const second = controlsOf(root, ids).map(({ id }) => id);
    changes.push(...watching.takeRecords());
    watching.disconnect();

    expect(first).toEqual(['e1', 'e2']);
    expect(second).toEqual(first);
    expect(changes).toEqual([]);
    expect(root.innerHTML).toBe('<input name="a"><input name="b">');
  });

  it('finds the element by its ID while it is on the page, and nothing once it is gone', () => {
    const root = page('<input name="a">');
    const ids = new ElementIds();
    const [control] = controlsOf(root, ids);
    if (!control) throw new Error('no control');

    expect(ids.elementOf(control.id)).toBe(control.element);
    control.element.remove();
    expect(ids.elementOf(control.id)).toBeUndefined();
    expect(ids.elementOf('e99')).toBeUndefined();
  });
});
