import { afterEach, describe, expect, it } from 'vitest';
import { ElementIds } from '../snapshot/ids';
import {
  actionsOf,
  besideTheApplication,
  pressAction,
  scrollPage,
  sendingPress,
  wayOn,
} from './actions';

/*
 * The buttons and links the auto-apply agent may press, read and pressed on a real page as
 * fillfree's script there does, with what may send the application marked.
 */

afterEach(() => {
  document.body.replaceChildren();
  window.scrollTo(0, 0);
});

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

/** The same, with each `<x-box>` showing what its `data-in` says from an open shadow root. */
const drawnIn = (html: string) => {
  const root = page(html);
  for (const host of root.querySelectorAll('x-box')) {
    host.attachShadow({ mode: 'open' }).innerHTML = host.getAttribute('data-in') ?? '';
  }
  return root;
};

/** What the agent is shown it may press, as name, kind and whether it may send. */
const read = (root: Element, ids = new ElementIds()) =>
  actionsOf(root, ids).map(({ label, role, submits, locked }) =>
    [label, role, submits ? 'submits' : '', locked ? 'locked' : ''].filter(Boolean).join(' · '),
  );

describe('what the agent may press, read', () => {
  it('lists the buttons and links a person sees, in order, and leaves out the questions’ own', () => {
    const root = page(`
      <nav><a href="/jobs">All jobs</a><button type="button">Menu</button></nav>
      <a href="/jobs/1/apply">Apply for this job</a>
      <form>
        <label for="name">Name</label><input id="name">
        <button type="button" aria-pressed="false">Yes</button>
        <button type="button" aria-pressed="false">No</button>
        <button type="button" aria-haspopup="listbox">Select One</button>
        <div role="switch" aria-checked="false" aria-label="Text me updates"></div>
        <div role="toolbar"><button type="button">Bold</button></div>
        <button type="button" hidden>Hidden</button>
        <button type="button"><svg></svg></button>
        <button type="button">Add another</button>
        <a href="/privacy">Privacy notice</a>
        <button type="submit">Submit application</button>
      </form>
      <footer><a href="/about">About us</a><a href="/careers">Careers at Northwind</a></footer>`);

    expect(read(root)).toEqual([
      'Apply for this job · link',
      'Add another · button',
      'Privacy notice · link',
      'Submit application · button · submits',
    ]);
  });

  it('marks what may send the application: its words, a submit of its form, or “Apply” in it', () => {
    const root = page(`
      <button type="button" id="visible-submit">Submit application</button>
      <a href="#" role="link">Send my application</a>
      <button type="button">Apply</button>
      <form>
        <button type="submit">Next</button>
        <button type="submit">Save and continue</button>
        <button type="button">Finish</button>
        <button>Go</button>
        <input type="submit" value="Complete">
        <button type="button">Apply</button>
      </form>`);

    expect(read(root)).toEqual([
      'Submit application · button · submits',
      'Send my application · link · submits',
      'Apply · button',
      'Next · button',
      'Save and continue · button',
      'Finish · button · submits',
      'Go · button · submits',
      'Complete · button · submits',
      'Apply · button · submits',
    ]);
  });

  it('marks a submit in a form beside the application’s, and not one alone in a form of its own', () => {
    const news = `<form><label>Email <input></label><button>Subscribe</button></form>`;
    const apartIn = (html: string) =>
      actionsOf(page(html), new ElementIds())
        .filter(({ apart }) => apart === true)
        .map(({ label }) => label);

    // A newsletter's in the page's footer, with as much to answer as a step of one question.
    expect(
      apartIn(`<form><label>Name <input></label><button>Submit application</button></form>${news}`),
    ).toEqual(['Subscribe']);
    // The application in no form at all, and its submit in one of its own, or named to its form.
    expect(
      apartIn(`<label>Name <input></label><label>City <input></label>
        <form><button>Submit application</button></form>${news}`),
    ).toEqual(['Subscribe']);
    expect(
      apartIn(`${news}<form id="apply"><label>Name <input></label><label>City <input></label></form>
        <button form="apply">Submit application</button>`),
    ).toEqual(['Subscribe']);
    // A page's search is its only form.
    expect(apartIn(`<form><label>Search <input></label><button>Find</button></form>`)).toEqual([]);
    // Never on one that sends nothing.
    expect(
      apartIn(`<label>Name <input></label><label>City <input></label>
        <form><label>Code <input></label><button type="button">Add</button></form>`),
    ).toEqual([]);
  });

  it('tells the application’s questions from those beside it', () => {
    const besideIn = (html: string) => {
      const root = page(html);
      const beside = besideTheApplication(root);
      return [...root.querySelectorAll('input')].filter(beside).map(({ name }) => name);
    };
    const ask = (name: string) => `<label>${name} <input name="${name}"></label>`;
    const news = `<form>${ask('news')}<button>Subscribe</button></form>`;
    const apply = `<form>${ask('name')}${ask('city')}<button>Submit application</button></form>`;

    expect(besideIn(apply)).toEqual([]);
    expect(besideIn(`${apply}${news}`)).toEqual(['news']);
    // In no form, where the site keeps its own.
    for (const place of ['header', 'footer', 'nav', 'search']) {
      expect(besideIn(`<${place}>${ask('jobs')}</${place}>${apply}`)).toEqual(['jobs']);
    }
    // One in no form elsewhere may be the application's, and so may all there are.
    expect(besideIn(`${apply}${ask('note')}`)).toEqual([]);
    expect(besideIn(`<header>${ask('name')}</header>`)).toEqual([]);
    // Its own form's, though the form has a head of its own.
    expect(
      besideIn(`<form><header>${ask('name')}</header>${ask('city')}
        <button>Submit application</button></form>`),
    ).toEqual([]);
    // The application in no form at all.
    expect(besideIn(`${ask('name')}${ask('city')}${news}`)).toEqual(['news']);
  });

  it('knows a form round what a page draws in shadow roots', () => {
    const field = (label: string) => `<x-box data-in="<label>${label} <input></label>"></x-box>`;
    const button = (words: string) => `<x-box data-in="<button>${words}</button>"></x-box>`;
    const apartIn = (root: Element) =>
      actionsOf(root, new ElementIds())
        .filter(({ apart }) => apart === true)
        .map(({ label }) => label);

    // Its fields each in one, its submit in the page or in one too, and the site's own footer.
    const news = `<footer><x-box data-in="<form><label>Email <input></label><label>Name <input></label><button>Send me news</button></form>"></x-box></footer>`;
    for (const submit of ['<button>Submit application</button>', button('Submit application')]) {
      const root = drawnIn(`${news}<form>${field('Name')}${submit}</form>`);
      expect(apartIn(root)).toEqual(['Send me news']);
      expect(wayOn(root, new ElementIds())?.label).toBe('Submit application');
    }
    const own = `<form>${field('Name')}${button('Submit application')}</form>`;
    const beside = `<footer><form>${field('Email')}${button('Send me news')}</form></footer>`;
    expect(apartIn(drawnIn(`${own}${beside}`))).toEqual(['Send me news']);
    // By its button's words, where the form beside it has as many fields.
    const search = `<form>${field('Town')}<button>Go</button></form>`;
    expect(
      apartIn(drawnIn(`${search}<form>${field('Why us?')}${button('Submit application')}</form>`)),
    ).toEqual(['Go']);

    // A component's own form, its fields the page's, shown in its slot.
    const slotted = drawnIn(
      `${search}<x-box data-in="<form><slot></slot><button>Submit application</button></form>"><label>Why us? <input></label></x-box>`,
    );
    expect(apartIn(slotted)).toEqual(['Go']);
    expect(wayOn(slotted, new ElementIds())?.label).toBe('Submit application');

    // "Apply" sends from inside a form, a link there is listed, and a menu's button isn't.
    expect(
      read(
        drawnIn(`<nav>${button('Continue')}</nav>
          <form>${button('Apply')}<x-box data-in="<a href='/terms'>Our terms</a>"></x-box></form>`),
      ),
    ).toEqual(['Apply · button · submits', 'Our terms · link']);
    // Nor is a press on one there the person's own submit.
    const pressed = (html: string) =>
      sendingPress(drawnIn(html).querySelector('x-box')?.shadowRoot?.querySelector('button'));
    expect(pressed(`<form>${button('Submit')}</form>`)).toBe(true);
    expect(pressed(`<nav>${button('Submit')}</nav>`)).toBe(false);
  });

  it('knows a short step of the application from a longer form beside it', () => {
    const search = `<form><label>Job title <input></label><label>Town <input></label>
      <button>Go</button></form>`;
    const step = (button: string) => `<form><label>Why us? <input></label>${button}</form>`;
    const apartIn = (html: string) =>
      actionsOf(page(html), new ElementIds())
        .filter(({ apart }) => apart === true)
        .map(({ label }) => label);

    // By what its own button says, in it or named to it from outside.
    for (const words of ['Submit application', 'Apply now', 'Next']) {
      expect(apartIn(`${search}${step(`<button>${words}</button>`)}`)).toEqual(['Go']);
    }
    expect(
      apartIn(`${search}${step('<div role="button" tabindex="0">Submit application</div>')}`),
    ).toEqual(['Go']);
    expect(
      apartIn(`${search}<form id="last"><label>Why us? <input></label></form>
        <button form="last">Submit application</button>`),
    ).toEqual(['Go']);
    // Its fields in no form, and its submit alone in one, or in none.
    const loose = '<label>Why us? <input></label>';
    expect(apartIn(`${search}${loose}<form><button>Submit application</button></form>`)).toEqual([
      'Go',
    ]);
    expect(apartIn(`${search}${loose}<button>Submit application</button>`)).toEqual(['Go']);
    // By where the site keeps its own, whatever their buttons say.
    for (const place of ['header', 'footer', 'nav', 'search']) {
      expect(
        apartIn(
          `<${place}>${search.replace('Go', 'Apply')}</${place}>${step('<button>Weiter</button>')}`,
        ),
      ).toEqual(place === 'nav' ? [] : ['Apply']);
    }
    expect(
      apartIn(
        `${search.replace('<form>', '<form role="search">')}${step('<button>Weiter</button>')}`,
      ),
    ).toEqual(['Go']);
    // Two that both say it: the one with more to answer.
    const note = `<form><label>Email <input></label><button>Send</button></form>`;
    const last = `<form><label>Why us? <input></label><label>When? <input></label>
      <button>Submit application</button></form>`;
    expect(apartIn(`${note}${last}`)).toEqual(['Send']);
    // The site's own is all there is.
    expect(apartIn(`<footer>${note}</footer>`)).toEqual([]);
  });

  it('names a submit with no words by what the browser draws on it, so the form’s only submit is shown', () => {
    const root = page(`
      <form><label for="name">Name</label><input id="name">
        <input type="submit"><input type="image" src="data:," width="80" height="24"><input type="button">
      </form>`);

    expect(read(root)).toEqual(['Submit · button · submits', 'Submit · button · submits']);
  });

  it('leaves out a question’s own buttons, and never a submit, a step’s or a section’s', () => {
    const root = page(`
      <div role="dialog" aria-label="Cookies"><p>We use cookies.</p><button>Accept</button></div>
      <form>
        <div class="select__control">
          <div><input role="combobox" aria-label="School" aria-expanded="false"></div>
          <div><button type="button" aria-label="Toggle flyout">▾</button></div>
        </div>
        <div class="field"><div><input role="combobox" aria-label="Location (City)"></div>
          <button type="button">Locate me</button></div>
        <div role="group" aria-label="Resume/CV">
          <div><button type="button">Attach</button><input type="file" aria-label="Attach"></div>
          <div><div><button type="button">Enter manually</button></div></div>
        </div>
        <section><h3>Links</h3><input aria-label="Harbour chart address"><input aria-label="Tide table address">
          <div><button type="button">Add another</button></div></section>
        <div class="step"><label>Phone<input></label><div><button type="button">Next</button></div></div>
        <div class="last"><label>Email<input></label><button type="submit">Send</button></div>
      </form>`);

    expect(read(root)).toEqual([
      'Accept · button',
      'Add another · button',
      'Next · button',
      'Send · button · submits',
    ]);
  });

  it('says a button the form holds back is locked, and keeps its ID while it’s on the page', () => {
    const root = page(`<form><button type="submit" disabled>Submit application</button></form>`);
    const ids = new ElementIds();

    const [first] = actionsOf(root, ids);
    root.querySelector('button')?.removeAttribute('disabled');
    const [then] = actionsOf(root, ids);

    expect(first).toMatchObject({ label: 'Submit application', locked: true, submits: true });
    expect(then).toMatchObject({ id: first?.id, locked: false });
  });
});

describe('the way on from a form, once every card is done (DESIGN 7)', () => {
  const wayOnOf = (html: string) => wayOn(page(html), new ElementIds())?.label;

  it('is its submit, or on a form of several steps, the button to the next', () => {
    expect(
      wayOnOf(`<form><button type="button">Add another</button><button>Send it</button></form>`),
    ).toBe('Send it');
    expect(
      wayOnOf(
        `<form><button type="button">Back</button><button type="button">Save and continue</button></form>`,
      ),
    ).toBe('Save and continue');
  });

  it('is the form’s own submit, not a link or button elsewhere that says it sends', () => {
    expect(
      wayOnOf(
        `<a href="/resume">Submit your resume</a><button type="button">Send feedback</button>
        <form><label>Name <input></label><button>Send it</button></form>`,
      ),
    ).toBe('Send it');
    // Nor a form's beside it, as a newsletter's under it.
    expect(
      wayOnOf(
        `<form><label>Name <input></label><label>City <input></label><button>Send it</button></form>
        <form><label>Email <input></label><button>Subscribe</button></form>`,
      ),
    ).toBe('Send it');
    // Nor a link in it, whatever it says.
    expect(
      wayOnOf(`<form><label>Name <input></label><a href="/mail">Send it by email</a></form>`),
    ).toBeUndefined();
    // A submit drawn as a plain button, after another that says it sends: the last, at the end.
    expect(
      wayOnOf(
        `<form><button type="button">Send code</button><label>Code <input></label>
        <button type="button">Submit application</button></form>`,
      ),
    ).toBe('Submit application');
  });

  it('is by the questions where the page has them in no form, as Ashby and Workday do', () => {
    const questions = `<div><label>Name <input></label></div><div><label>City <input></label></div>`;
    const chat = `<div><label>Ask us <textarea></textarea></label><button>Send</button></div>`;
    expect(
      wayOnOf(
        `<button>Submit your resume</button>
        <main><div>${questions}</div><button>Submit application</button></main>${chat}
        <footer><label>Email <input></label><button>Send me news</button></footer>`,
      ),
    ).toBe('Submit application');
    // Even with its submit in a form of its own, under them.
    expect(
      wayOnOf(`<main>${questions}<form><button>Submit application</button></form></main>`),
    ).toBe('Submit application');
    // One question's own button that sends doesn't stand for the page's.
    expect(
      wayOnOf(
        `<main><div><label>Phone <input></label><button>Send code</button></div>
        ${questions}<button>Submit application</button></main>`,
      ),
    ).toBe('Submit application');
    // A step of several, beside a form that isn't the application's.
    expect(
      wayOnOf(
        `<form><label>Search <input></label><button>Go</button></form>
        <main>${questions}<div><button>Back</button><button>Save and continue</button></div></main>`,
      ),
    ).toBe('Save and continue');
    // However much more the site itself asks, in a search of its own or over the page.
    const filters = `<label>Team <input></label><label>City <input></label><label>Tag <input></label>`;
    for (const search of [`<form>${filters}<button>Go</button></form>`, `<nav>${filters}</nav>`]) {
      expect(
        wayOnOf(
          `${search}<main>${questions}<button>Submit application</button></main>
          <button>Send feedback</button>`,
        ),
      ).toBe('Submit application');
    }
    // The last step, which asks nothing: it's there to look over.
    expect(wayOnOf(`<main><p>Review</p><button>Back</button><button>Submit</button></main>`)).toBe(
      'Submit',
    );
    expect(
      wayOnOf(`<main>${questions}<button disabled>Submit application</button></main>`),
    ).toBeUndefined();
    expect(wayOnOf(`<main>${questions}<button>Upload file</button></main>`)).toBeUndefined();
  });

  it('is the form’s where there’s one, though something beside it asks and sends too', () => {
    expect(
      wayOnOf(
        `<form><label>Name <input></label><button type="button">Submit application</button></form>
        <div><label>Ask us <textarea></textarea></label><button>Send</button></div>`,
      ),
    ).toBe('Submit application');
  });

  it('is the dialog’s where the application is in one, and never another dialog’s over it', () => {
    const questions = `<label>Name <input></label><label>City <input></label>`;
    expect(
      wayOnOf(
        `<div role="dialog">${questions}<button>Submit application</button></div>
        <div><label>Ask us <textarea></textarea></label><button>Send</button></div>`,
      ),
    ).toBe('Submit application');
    const cookies = `<div role="dialog"><label>Ads <input type="checkbox"></label><button>Continue</button></div>`;
    expect(wayOnOf(`<main>${questions}<button>Next</button></main>${cookies}`)).toBe('Next');
    // Nor a button on the page behind one that asks nothing more.
    expect(
      wayOnOf(
        `<div role="dialog"><button>Submit application</button></div><button>Send feedback</button>`,
      ),
    ).toBe('Submit application');
  });

  it.each([
    ['a button', `<button>Send feedback</button>`],
    ['a chat', `<div><textarea aria-label="Ask us"></textarea><button>Send</button></div>`],
    [
      'a chat in a dialog',
      `<div role="dialog"><textarea aria-label="Ask us"></textarea><button>Send</button></div>`,
    ],
    ['a newsletter', `<form><label>Email <input></label><button>Subscribe</button></form>`],
    [
      'the site’s newsletter in no form',
      `<footer><label>Email <input></label><button>Send me news</button></footer>`,
    ],
    [
      'the site’s search',
      `<header><form role="search"><input aria-label="Search"><button>Go</button></form></header>`,
    ],
    [
      'a notice of cookies',
      `<div role="dialog"><label>Ads <input type="checkbox"></label>
      <label>Maps <input type="checkbox"></label><button>Continue</button></div>`,
    ],
    [
      'a notice of cookies that’s closed',
      `<div role="dialog" style="display: none"><label>Ads <input></label><label>Maps <input></label>
      <label>Films <input></label><button>Save and continue</button></div>`,
    ],
  ])('is the application’s, not that of %s beside it', (_, beside) => {
    const questions = `<div><label>Name <input></label></div><div><label>City <input></label></div>`;
    const submit = `<button>Submit application</button>`;
    for (const application of [
      `<form>${questions}${submit}</form>`,
      // Ashby's and Workday's, in no form.
      `<main>${questions}${submit}</main>`,
      // Its submit in a form of its own, under its questions.
      `<main>${questions}<form>${submit}</form></main>`,
      // The last step, which asks nothing: it's there to look over.
      `<main><p>Review</p>${submit}</main>`,
      `<div role="dialog">${questions}${submit}</div>`,
    ]) {
      expect(wayOnOf(application + beside), application).toBe('Submit application');
      expect(wayOnOf(beside + application), application).toBe('Submit application');
    }
    for (const step of [
      `<main>${questions}<button>Next</button></main>`,
      `<div role="dialog">${questions}<button>Next</button></div>`,
    ]) {
      expect(wayOnOf(step + beside), step).toBe('Next');
      expect(wayOnOf(beside + step), step).toBe('Next');
    }
  });

  it('is by the questions through the shadow roots they’re in too', () => {
    const root = page('<div></div><button>Send feedback</button>');
    const shadow = root.querySelector('div')?.attachShadow({ mode: 'open' });
    if (shadow === undefined) throw new Error('No shadow root');
    shadow.innerHTML = `<label>Name <input></label><button>Submit application</button>`;
    expect(wayOn(root, new ElementIds())?.label).toBe('Submit application');
  });

  it('is nothing where the submit is held back, even with a next step or a send word by it', () => {
    expect(
      wayOnOf(
        `<form><button type="button">Continue</button><button disabled>Send it</button></form>`,
      ),
    ).toBeUndefined();
    expect(
      wayOnOf(
        `<form><button type="button">Send code</button><label>Code <input></label>
        <button disabled>Submit application</button></form>`,
      ),
    ).toBeUndefined();
    expect(wayOnOf(`<form><button type="button">Back</button></form>`)).toBeUndefined();
    expect(wayOnOf(`<form><button type="button" disabled>Next</button></form>`)).toBeUndefined();
  });
});

describe('what the agent may press, pressed', () => {
  it('presses the one named, as a click does, and says its name', () => {
    const root = page(
      `<button type="button">Add another</button><button type="button">Next</button>`,
    );
    const ids = new ElementIds();
    const pressed: string[] = [];
    root.addEventListener('click', ({ target }) => pressed.push((target as Element).textContent));
    const next = actionsOf(root, ids).find(({ label }) => label === 'Next');

    expect(pressAction(root, next?.id ?? '', ids)).toEqual({ done: true, value: 'Next' });
    expect(pressed).toEqual(['Next']);
  });

  it('presses nothing that isn’t one of them, has gone, or is locked', () => {
    const root = page(`
      <label for="name">Name</label><input id="name">
      <button type="button" disabled>Next</button>
      <button type="button">Back</button>`);
    const ids = new ElementIds();
    let clicks = 0;
    root.addEventListener('click', () => (clicks += 1));
    const field = ids.idOf(root.querySelector('input') as Element);
    const [next, back] = actionsOf(root, ids);
    root.querySelector('button:last-of-type')?.remove();

    expect(pressAction(root, field, ids)).toEqual({ done: false, why: 'gone' });
    expect(pressAction(root, 'e99', ids)).toEqual({ done: false, why: 'gone' });
    expect(pressAction(root, back?.id ?? '', ids)).toEqual({ done: false, why: 'gone' });
    expect(pressAction(root, next?.id ?? '', ids)).toEqual({ done: false, why: 'locked' });
    expect(clicks).toBe(0);
  });

  it('presses nothing that starts an assessment, which is the person’s to do (SPEC 2.4)', () => {
    const root = page(`
      <form>
        <button type="button">Start the 30-minute test</button>
        <a href="#record">Record your answer</a>
        <button type="button">Next</button>
      </form>`);
    const ids = new ElementIds();
    const pressed: string[] = [];
    root.addEventListener('click', (event) => {
      event.preventDefault();
      pressed.push((event.target as Element).textContent);
    });
    const [start, record, next] = actionsOf(root, ids);

    expect(pressAction(root, start?.id ?? '', ids)).toEqual({ done: false, why: 'refused' });
    expect(pressAction(root, record?.id ?? '', ids)).toEqual({ done: false, why: 'refused' });
    expect(pressAction(root, next?.id ?? '', ids)).toEqual({ done: true, value: 'Next' });
    expect(pressed).toEqual(['Next']);
  });

  it('scrolls the page most of a window’s height, down and back up', () => {
    page(`<div style="height: 5000px">A long form</div>`);

    expect(scrollPage(document, 'down')).toBe(true);
    const down = window.scrollY;
    expect(scrollPage(document, 'up')).toBe(true);

    expect(down).toBe(Math.round(window.innerHeight * 0.8));
    expect(window.scrollY).toBe(0);
  });
});
