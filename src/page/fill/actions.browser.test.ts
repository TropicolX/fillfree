import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it('marks an “Apply” in no form where it comes after the application’s questions', () => {
    const asked = `<label>Name <input></label><label>City <input></label>`;
    const ticks = `<label><input type="checkbox">Yes</label>`.repeat(3);
    const applies = (html: string, words = 'Apply') => {
      const root = page(`${html}<button type="button">${words}</button>`);
      const button = [...root.querySelectorAll('button')].at(-1);
      const marked = read(root).at(-1) === `${words} · button · submits`;
      // The person's own press is read as the agent's is.
      expect(sendingPress(button)).toBe(marked);
      root.remove();
      return marked;
    };
    for (const words of ['Apply', 'Apply now', 'Click to apply', 'APPLY FOR THIS JOB'])
      expect(applies(asked, words), words).toBe(true);
    expect(applies(asked + ticks)).toBe(true);
    // A tick or two may be a notice's, and one question a search's, however many controls it has.
    const radio = `<label><input type="radio" name="moves">Yes</label>`;
    for (const less of [
      '',
      ticks,
      `<label>Place <input></label>`,
      `<div role="combobox" aria-label="Place"><input></div>`,
      radio + radio,
      `<button type="button" aria-pressed="false">Yes</button>`.repeat(2),
    ])
      expect(applies(`<div>${less}</div>`), less).toBe(false);
    expect(applies(`<fieldset>${radio + radio}</fieldset><label>City <input></label>`)).toBe(true);
    expect(applies(`<label>Place <input></label>${ticks}`)).toBe(true);
    const place = `<label>Place <input></label>`;
    for (const [first, second] of [
      [ticks, place],
      [place, ticks],
    ]) {
      const root = page(`${first}<button type="button">Apply</button>${second}`);
      expect(read(root)).toEqual(['Apply · button']);
      expect(sendingPress(root.querySelector('button'))).toBe(false);
      root.remove();
    }
    // Nor do these say it's an application's: the site's own, a form's or a dialog's, or unseen.
    for (const others of [
      `<header>${asked}</header>`,
      `<form>${asked}<button type="button">Go</button></form>`,
      `<form>${asked}<label>Phone <input></label><button>Apply</button></form>${asked}`,
      `<div role="dialog">${asked}</div>`,
      `<div role="alertdialog">${asked}</div>`,
      `<div hidden>${asked}</div>`,
    ])
      expect(applies(others), others).toBe(false);
    // One before them opens the application, and a link always does.
    expect(read(page(`<button type="button">Apply</button>${asked}`))).toEqual(['Apply · button']);
    expect(read(page(`${asked}<a href="/apply">Apply</a>`))).toEqual(['Apply · link']);
    expect(sendingPress(document.querySelector('a'))).toBe(false);
    // Nor is a press of any other button there one that sends.
    const add = page(`${asked}<button type="button">Add another</button>`);
    expect(sendingPress(add.querySelector('button'))).toBe(false);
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

  describe('beside a notice of cookies', () => {
    const ask = (name: string) => `<label>${name} <input name="${name}"></label>`;
    const tick = (name: string) => `<label>${name} <input type="checkbox" name="${name}"></label>`;
    const press = (words: string) => `<button>${words}</button>`;
    const hidden = (html: string) => `<div style="display: none">${html}</div>`;
    const ticks = ['ads', 'maps', 'films', 'application'].map(tick).join('');
    const dialog = (html: string) => `<div role="dialog">${html}</div>`;
    /** A page as it's read, on a page of its own: what's the notice's told apart from the rest. */
    const readOf = (html: string) => {
      document.body.replaceChildren();
      const root = page(html);
      const ids = new ElementIds();
      const inNotice = (element: Element | undefined) =>
        element?.closest('[data-notice]') !== null && element !== undefined;
      const beside = [...root.querySelectorAll('input')].filter(besideTheApplication(root));
      const apart = actionsOf(root, ids).filter((action) => action.apart === true);
      const isNotices = ({ id }: { id: string }) => inNotice(ids.elementOf(id));
      return {
        notices: {
          beside: beside.filter(inNotice).map(({ name }) => name),
          apart: apart.filter(isNotices).map(({ label }) => label),
        },
        rest: {
          beside: beside.filter((each) => !inNotice(each)).map(({ name }) => name),
          apart: apart.filter((each) => !isNotices(each)).map(({ label }) => label),
          way: wayOn(root, ids)?.label,
        },
      };
    };

    const steps = hidden(['name', 'city', 'phone', 'why'].map(ask).join(''));
    const news = `<form>${ask('email')}${press('Subscribe')}</form>`;
    const search = `<form>${ask('jobs')}${press('Go')}</form>`;
    const asked = `${ask('name')}${ask('city')}${tick('agree')}`;
    const SEND = 'Submit application';
    /** Applications as pages draw them, with what's round each, and the button that sends it. */
    const applications: [string, string, string | undefined][] = [
      ['a form', `<form>${asked}${press(SEND)}</form>`, SEND],
      ['no form', `<main>${asked}${press(SEND)}</main>`, SEND],
      ['a step in neither', `<main>${asked}${press('Next')}</main>`, 'Next'],
      ['a dialog', dialog(`${asked}${press(SEND)}`), SEND],
      [
        'another language',
        `<form>${asked}${press('Bewerbung absenden')}</form>`,
        'Bewerbung absenden',
      ],
      ['a step', `<form>${asked}${press('Next')}</form>${news}`, 'Next'],
      [
        'a chat beside it',
        `<form>${asked}${press('Bewerbung absenden')}</form><div>${ask('chat')}</div>`,
        'Bewerbung absenden',
      ],
      ['a step in no form', dialog(`${asked}${press('Continue')}`), 'Continue'],
      ['its other steps', `<form>${steps}<p>Look it over</p>${press(SEND)}</form>${news}`, SEND],
      [
        'its button named to it',
        `<form id="own">${steps}</form><button form="own">${SEND}</button>${news}`,
        SEND,
      ],
      ['its button loose', `<form>${steps}</form>${press(SEND)}${news}`, SEND],
      ['its button under it', dialog(`<form>${asked}</form><footer>${press(SEND)}</footer>`), SEND],
      ['a search above it', dialog(`${search}<form>${asked}</form>${press(SEND)}`), SEND],
      ['a search in it', dialog(`${search}${asked}${press(SEND)}`), SEND],
      [
        'ticks alone',
        `${dialog(`${tick('radar')}${tick('sonar')}${press('Next')}`)}${news}`,
        'Next',
      ],
      ['a last word', `<form>${asked}${press(SEND)}</form>${dialog(press('Submit'))}`, SEND],
      ['nothing asked', `<form><p>Look it over</p>${press(SEND)}</form>`, SEND],
    ];

    it.each(applications)('reads the rest as it would with none open: %s', (_, html, way) => {
      const alone = readOf(html).rest;
      expect(alone.way).toBe(way);
      const words = '<h2>We use cookies</h2>';
      for (const says of ['Apply', 'Continue', 'Submit choices', 'Save', 'Weiter']) {
        for (const notice of [
          `<div role="dialog" data-notice>${words}${ticks}${press(says)}</div>`,
          `<div role="alertdialog" aria-label="Cookies" data-notice><form>${ticks}${press(says)}</form></div>`,
          `<dialog open data-notice><form method="dialog"><p>Cookie-Einstellungen</p>${ticks}
            ${press(says)}</form></dialog>`,
          // Its list of partners is out of sight, with a search and an icon to go back.
          `<div role="dialog" data-notice>${words}${ticks}${press(says)}
            ${hidden(`${ask('partners')}<button aria-label="Next"></button>`)}</div>`,
        ]) {
          for (const both of [html + notice, notice + html]) {
            const { rest, notices } = readOf(both);
            expect(rest, both).toEqual(alone);
            expect(notices.apart, both).toEqual([says]);
            expect(notices.beside.slice(0, 4), both).toEqual([
              'ads',
              'maps',
              'films',
              'application',
            ]);
          }
        }
        // Closed, or with only its buttons on show, as before a person asks for its choices.
        const all = `${words}${ticks}${ask('partners')}${press(says)}`;
        for (const notice of [
          `<div role="dialog" data-notice style="display: none">${all}</div>`,
          `<div role="dialog" data-notice>${press('Accept all')}${hidden(all)}</div>`,
        ]) {
          for (const both of [html + notice, notice + html]) {
            const { rest, notices } = readOf(both);
            expect(rest, both).toEqual(alone);
            expect(notices.beside, both).toHaveLength(5);
          }
        }
      }
    });

    it('knows one whose ticks are drawn as switches, or that a page draws in a shadow root', () => {
      const form = `<form>${ask('name')}${press('Bewerbung absenden')}</form>`;
      const switches = '<button role="switch" aria-checked="false">Application</button>'.repeat(3);
      const drawn = `<div role="dialog" data-notice>Cookies ${switches}${press('Apply')}</div>`;
      expect(readOf(drawn + form).notices.apart).toEqual(['Apply']);

      document.body.replaceChildren();
      const box = `<div role=dialog><p>Cookies</p>${ticks}${press('Apply')}</div>`;
      const root = drawnIn(`${form}<x-box data-in='${box}'></x-box>`);
      expect(actionsOf(root, new ElementIds()).filter(({ apart }) => apart === true)).toEqual([
        expect.objectContaining({ label: 'Apply' }),
      ]);
    });

    it('never takes an application’s own dialog for one, though it says it, beside a form', () => {
      const policy = tick('our policy on cookies');
      const both = `<p>Cookies</p>${tick('terms')}${policy}`;
      for (const inside of [
        `<p>Cookies</p>${policy}${press('Absenden')}`,
        `${ask('name')}${both}${press('Absenden')}`,
        ...[
          SEND,
          'Submit',
          'Send',
          'Finish',
          'Complete',
          'Next',
          'Review',
          'Save and continue',
        ].map((words) => `${both}${press(words)}`),
      ]) {
        expect(readOf(dialog(inside) + news).rest.beside, inside).toEqual(['email']);
      }
      // By what it keeps of its earlier steps, or by saying it only of a policy, over a posting.
      const ticksToo = `${tick('terms')}${policy}`;
      const link = '<p>See our <a href="#policy">policy on cookies</a>.</p>';
      for (const words of ['Apply', 'Continue', 'Bewerbung absenden']) {
        for (const inside of [
          `${steps}<p>Cookies</p>${ticksToo}`,
          `${hidden(ask('name') + ask('city'))}<p>Cookies</p>${ticksToo}`,
          `<form>${steps}<p>Cookies</p>${ticksToo}</form>`,
          `${steps}<p>Look it over</p>${link}`,
          `<p>Look it over</p>${link}`,
          ticksToo,
          `${tick('terms')}${tick('news')}${link}`,
          `${tick('terms')}${tick('news')}<button aria-label="Cookies">?</button>`,
          `${ticksToo}<script type="text/plain">document.cookie</script>`,
          `${ticksToo}<style>.cookie-list { color: red; }</style>`,
        ]) {
          for (const beside of [`<main>${press('Apply')}</main>`, news]) {
            const { rest } = readOf(beside + dialog(inside + press(words)));
            const said = `${beside}${words}${inside}`;
            expect(
              rest.beside.filter((name) => name !== 'email'),
              said,
            ).toEqual([]);
            expect(
              rest.apart.filter((name) => name !== 'Subscribe'),
              said,
            ).toEqual([]);
          }
        }
      }
    });

    it('never takes one for a notice where the employer is named so, as the page’s title says', () => {
      const titled = document.title;
      const step = `<h2>Apply to Saltmarsh Cookies</h2>${tick('Monday')}${tick('Friday')}`;
      const review = '<h2>Apply to Saltmarsh Cookies</h2><p>Look it over</p>';
      try {
        for (const title of ['Baker at Saltmarsh Cookies', 'Jobs at Saltmarsh']) {
          document.title = title;
          const isNamedSo = title.includes('Cookies');
          for (const inside of [step, review]) {
            const { rest } = readOf(
              `<main>${press('Apply')}</main>${dialog(`${inside}${press('Apply')}`)}`,
            );
            expect(rest.apart, `${title} ${inside}`).toEqual(isNamedSo ? [] : ['Apply']);
            expect(rest.way, `${title} ${inside}`).toBe(isNamedSo ? 'Apply' : undefined);
          }
        }
      } finally {
        document.title = titled;
      }
    });

    it('never takes a dialog of ticks that doesn’t say so for one, nor a form that does', () => {
      const both = `${tick('radar')}${tick('sonar')}`;
      for (const words of ['Next', 'Continue', 'Weiter', 'Speichern'])
        expect(readOf(news + dialog(both + press(words))).rest.beside, words).toEqual(['email']);
      const form = `<form><p>Cookies</p>${both}${press('Absenden')}</form>`;
      expect(readOf(search + form).rest.beside).toEqual(['jobs']);
    });

    it('leaves one be where nothing else on the page asks or sends, but what the site keeps', () => {
      const one = `<div role="dialog">Cookies ${ticks}${press('Apply')}</div>`;
      for (const beside of [
        '',
        press('Share'),
        `<footer>${ask('email')}${press('Send')}</footer>`,
      ]) {
        const { beside: aside, apart } = readOf(one + beside).rest;
        expect(
          aside.filter((name) => name !== 'email'),
          beside,
        ).toEqual([]);
        expect(apart, beside).toEqual([]);
      }
    });

    it('reads one of hundreds of partners once, not once for each', () => {
      const partners = Array.from({ length: 300 }, (_, at) => tick(`p${String(at)}`)).join('');
      const root = page(`<form>${ask('name')}${press(SEND)}</form>
        <div role="dialog">Cookies ${partners}${press('Apply')}</div>`);
      const styles = vi.spyOn(globalThis, 'getComputedStyle');
      const inputs = [...root.querySelectorAll('input')];

      const beside = besideTheApplication(root);
      const first = styles.mock.calls.length;
      expect(inputs.filter(beside)).toHaveLength(300);

      expect(styles.mock.calls.length - first).toBeLessThan(50);
    });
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

  it('is in no form where the application is in none, as Ashby’s and Workday’s are', () => {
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

  it('is the dialog’s where the application is in one, whatever the page behind it has', () => {
    const questions = `<label>Name <input></label><label>City <input></label>`;
    expect(
      wayOnOf(
        `<div role="dialog">${questions}<button>Submit application</button></div>
        <div><label>Ask us <textarea></textarea></label><button>Send</button></div>`,
      ),
    ).toBe('Submit application');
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
      `<div role="dialog">Cookies <label>Ads <input type="checkbox"></label>
      <label>Maps <input type="checkbox"></label><button>Continue</button></div>`,
    ],
    [
      'a notice with a form of its own',
      `<dialog open><form method="dialog">Cookies <label>Ads <input type="checkbox"></label>
      <label>Maps <input type="checkbox"></label><button>Submit choices</button></form></dialog>`,
    ],
    [
      'a list of other jobs',
      `<section><label>Place <input></label><button>Find</button><button>Apply</button></section>`,
    ],
    [
      'a notice of cookies that’s closed',
      `<div role="dialog" style="display: none">Cookies <label>Ads <input></label><label>Maps <input></label>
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
    const ticks = `<label>Radar <input type="checkbox"></label><label>Sonar <input type="checkbox"></label>`;
    for (const step of [
      `<main>${questions}<button>Next</button></main>`,
      `<div role="dialog">${questions}<button>Next</button></div>`,
      `<div role="dialog">${ticks}<button>Next</button></div>`,
    ]) {
      expect(wayOnOf(step + beside), step).toBe('Next');
      expect(wayOnOf(beside + step), step).toBe('Next');
    }
  });

  it('is the one that names the application, over a dialog’s or a form’s that says no such thing', () => {
    const app = `<main><label>Name <input></label><button>Submit application</button></main>`;
    const ask = (more = '') => `<label>Ask us <input></label>${more}`;
    for (const beside of [
      `<div role="dialog">${ask()}<button>Send</button></div>`,
      `<div role="dialog">${ask('<label>Your email <input></label>')}<button>Send message</button></div>`,
      `<form><button>Sign out</button></form>`,
    ]) {
      expect(wayOnOf(app + beside), beside).toBe('Submit application');
      expect(wayOnOf(beside + app), beside).toBe('Submit application');
    }
    // Held back until it's done, it's still the one: never the other for want of it.
    expect(
      wayOnOf(
        `<div role="dialog">${ask()}<button>Send</button></div><button disabled>Submit application</button>`,
      ),
    ).toBeUndefined();
    // Never one that names it and doesn't send it, though it's a button of its form.
    document.body.replaceChildren();
    expect(
      wayOnOf(
        `<form id="own"><label>Name <input></label></form>
        <button form="own">Submit application</button><button form="own">Save application</button>`,
      ),
    ).toBe('Submit application');
    // Even in the page's own footer, stuck to the window's foot.
    expect(
      wayOnOf(
        `<main><label>Name <input></label></main><footer><button>Submit application</button></footer>`,
      ),
    ).toBe('Submit application');
  });

  it('is never one that says more than that it sends the application', () => {
    const asked = `<label>Name <input></label><label>City <input></label>`;
    for (const more of [
      'How do I submit my application?',
      'Submit a general application',
      'Submit another application',
      'Submit application for another job',
      'Finish application later',
      'Send us your application questions',
    ]) {
      const button = `<button>${more}</button>`;
      expect(wayOnOf(`<form>${asked}<button>Send</button></form>${button}`), more).toBe('Send');
      expect(wayOnOf(`<main>${asked}<button>Submit application</button></main>${button}`)).toBe(
        'Submit application',
      );
      expect(wayOnOf(`<main>${asked}${button}</main>`), more).toBeUndefined();
    }
    const chat = `<div role="dialog"><textarea aria-label="Ask us"></textarea><button>Send</button></div>`;
    for (const words of [
      'Submit your application',
      'Send application',
      'Send in my application',
      'Finish the application',
      'Complete this application',
      'Submit job application',
      'Submit Application →',
    ])
      expect(wayOnOf(`${chat}<main>${asked}<button>${words}</button></main>`)).toBe(words);
  });

  it('is nothing where an “Apply” may be the one, never a “Next” or a “Continue” elsewhere on the page', () => {
    const asked = `<label>Name <input></label><label>City <input></label>`;
    for (const words of ['Apply', 'Apply now', 'Click to apply'])
      for (const beside of [
        `<section><p>Jobs like it</p><button>Next</button></section>`,
        `<div>We use cookies<button>Continue</button></div>`,
        `<button>Submit</button>`,
      ]) {
        const application = `<main>${asked}<button>${words}</button></main>`;
        expect(wayOnOf(application + beside), words).toBeUndefined();
        expect(wayOnOf(beside + application), words).toBeUndefined();
        const before = `<main><button>${words}</button>${asked}</main>`;
        expect(wayOnOf(before), words).toBeUndefined();
      }
    // One that goes with a question of its own, as a list of jobs' filter has, isn't it.
    const filter = `<section><label>Place <input></label><button>Apply</button></section>`;
    expect(wayOnOf(`<main>${asked}<button>Next</button></main>${filter}`)).toBe('Next');
    // Nor is the site's own.
    const site = `<header><button>Apply</button></header>`;
    expect(wayOnOf(`${site}<main>${asked}<button>Next</button></main>`)).toBe('Next');
  });

  it('is never on the page behind a dialog that asks something, whatever the dialog’s own says', () => {
    const asked = `<label>Name <input></label><label>City <input></label>`;
    const behind = `<main><ul><li>Fleet Planner</li></ul><button>Next</button></main>`;
    for (const words of ['Save & continue', 'Continue to review', 'Next →', 'Weiter'])
      for (const over of [
        `<div role="dialog">${asked}<button>${words}</button></div>`,
        `<dialog open>${asked}<button>${words}</button></dialog>`,
      ]) {
        expect(wayOnOf(behind + over), words).toBeUndefined();
        expect(wayOnOf(over + behind), words).toBeUndefined();
      }
    // A notice of cookies asks nothing of the application's, and nor does a closed dialog.
    const ticks = `<label>Ads <input type="checkbox"></label><label>Maps <input type="checkbox"></label>`;
    for (const over of [
      `<div role="dialog">Cookies ${ticks}<button>OK</button></div>`,
      `<div role="dialog" style="display: none">${asked}<button>OK</button></div>`,
      `<div role="dialog"><p>Welcome</p><button>OK</button></div>`,
    ])
      expect(wayOnOf(`<main>${asked}<button>Next</button></main>${over}`), over).toBe('Next');
  });

  it('is found beside a tick or a field no one sees, as a submit is often drawn', () => {
    const asked = `<div><label>Name <input></label></div><div><label>City <input></label></div>`;
    const agree = `<label><input type="checkbox"> I agree</label>`;
    for (const beside of [
      agree,
      `${agree}<label><input type="checkbox"> Write to me</label>`,
      `<textarea name="check" style="display: none"></textarea>`,
      `<input name="site" style="display: none">`,
    ]) {
      const foot = `<div>${beside}<button>Submit</button></div>`;
      expect(wayOnOf(`<main>${asked}${foot}</main>`), beside).toBe('Submit');
      // One question, and all it asks beside it.
      expect(wayOnOf(`<main><label>Why us? <input></label>${foot}</main>`), beside).toBe('Submit');
    }
    // A newsletter's own stays its own beside an application of nothing but ticks.
    expect(
      wayOnOf(
        `<main><p>${agree}</p><p>${agree}</p><button>Weiter</button></main>
        <aside><label>Email <input></label><button>Submit</button></aside>`,
      ),
    ).toBeUndefined();
    // What a notice of cookies asks is no more that the page asks.
    expect(
      wayOnOf(
        `<main><div><label>Why us? <input></label><button>Submit</button></div></main>
        <div role="dialog">Cookies ${agree}${agree}<button>Save choices</button></div>`,
      ),
    ).toBe('Submit');
  });

  it('is the one named to the form from outside it, whatever it says', () => {
    // Each on a page of its own, as the button finds its form by its ID.
    const named = (own: string, beside = '') => {
      document.body.replaceChildren();
      return wayOnOf(
        `<form id="own"><label>Name <input></label><label>City <input></label></form>${own}${beside}`,
      );
    };
    for (const words of ['Submit', 'Apply', 'Finish', 'Next', 'Apply now', 'Bewerben'])
      expect(named(`<button form="own">${words}</button>`), words).toBe(words);
    // Beside another of the form's, the one that says it sends.
    for (const words of ['Submit', 'Apply', 'Finish', 'Complete'])
      expect(
        named(`<button form="own">${words}</button><button form="own">Save draft</button>`),
        words,
      ).toBe(words);
    for (const words of ['Next', 'Continue', 'Save and continue'])
      for (const beside of ['Save draft', 'Save for later', 'Back'])
        expect(
          named(`<button form="own">${words}</button><button form="own">${beside}</button>`),
          `${words}, ${beside}`,
        ).toBe(words);
    expect(named(`<button form="own">Submit</button><button form="own">Next</button>`)).toBe(
      'Submit',
    );
    expect(
      named(`<button form="own">Bewerben</button><button form="own">Speichern</button>`),
    ).toBeUndefined();
    // Beside one that's loose, and one that isn't named to it is never it.
    expect(named(`<button form="own">Submit</button>`, `<button>Next</button>`)).toBe('Submit');
    expect(named('', `<button>Submit</button>`)).toBeUndefined();
  });

  it('is the page’s only “Submit”, whatever search of its own the site has', () => {
    const search = `<form role="search"><input aria-label="Search"><button>Go</button></form>`;
    const review = `<main><p>Look it over</p><button>Submit</button></main>`;
    expect(wayOnOf(`<header>${search}</header>${review}`)).toBe('Submit');
    expect(wayOnOf(`${search}${review}`)).toBe('Submit');
    expect(wayOnOf(`${review}<footer>${search}</footer>`)).toBe('Submit');
    // With no other on the page, the site's is as it was.
    expect(wayOnOf(`<header>${search}</header><main><p>Look it over</p></main>`)).toBe('Go');
    // One the site's isn't, though it asks nothing, may be the application's.
    expect(wayOnOf(`<header>${search}</header><form><button>Senden</button></form>${review}`)).toBe(
      'Senden',
    );
  });

  it('is the form’s or the dialog’s as before, with one in neither that doesn’t name the application, or beside one that says it sends', () => {
    const asked = `<label>Name <input></label>`;
    for (const words of ['Send', 'Apply', 'Submit', 'Finish', 'Complete', 'Send your application'])
      for (const loose of ['Submit', 'Next', 'Submit feedback', 'Start an application'])
        expect(
          wayOnOf(
            `<div role="dialog">${asked}<button>${words}</button></div><button>${loose}</button>`,
          ),
          `${words}, ${loose}`,
        ).toBe(words);
    for (const words of ['Apply', 'Submit', 'Finish', 'Complete', 'Next', 'Send your application'])
      expect(
        wayOnOf(
          `<div role="dialog">${asked}<button>${words}</button></div><button>Submit application</button>`,
        ),
        words,
      ).toBe(words);
  });

  it('is one in no form that says only “Submit” or “Next” where there’s just the one', () => {
    const asked = `<label>Name <input></label><label>City <input></label>`;
    for (const words of ['Apply', 'Apply now'])
      expect(wayOnOf(`<main>${asked}<button>${words}</button></main>`), words).toBe(words);
    for (const words of ['Submit', 'Finish', 'Complete', 'Next', 'Continue', 'Save and continue']) {
      const button = `<button>${words}</button>`;
      expect(wayOnOf(`<main>${asked}${button}</main>`), words).toBe(words);
      expect(wayOnOf(`<main><p>Look it over</p>${button}</main>`), words).toBe(words);
      // One question and its button, all the page asks.
      const one = `<div><label>Why us? <input></label>${button}</div>`;
      expect(wayOnOf(`<main>${one}</main>`), words).toBe(words);
      expect(
        wayOnOf(`<main>${one}</main><footer><label>Email <input></label></footer>`),
        words,
      ).toBe(words);
      // A page of other jobs has its own, and a newsletter's or a code's goes with its question.
      expect(wayOnOf(`<main>${asked}${button}</main>${button}`), words).toBeUndefined();
      for (const own of [button, `<p>${button}</p>`]) {
        const code = `<div><label>Code <input></label>${own}</div>`;
        expect(wayOnOf(`<main>${asked}</main>${code}`), words).toBeUndefined();
      }
      expect(wayOnOf(`<main>${asked}</main><footer>${button}</footer>`), words).toBeUndefined();
      // Nor where a form's asked, whose own button says nothing fillfree knows.
      const form = `<form>${asked}<button type="button">Weiter</button></form>`;
      expect(wayOnOf(form + button), words).toBeUndefined();
    }
    const others = [
      'Submit feedback',
      'Preview, then submit',
      'Send',
      'Apply filters',
      'Next jobs',
    ];
    for (const words of others)
      expect(wayOnOf(`<main>${asked}<button>${words}</button></main>`), words).toBeUndefined();
    // Hidden questions don't count as more that the page asks.
    expect(
      wayOnOf(
        `<main><div><label>Why us? <input></label><button>Submit</button></div>
        <div style="display: none">${asked}</div></main>`,
      ),
    ).toBe('Submit');
  });

  it('is found in the shadow root its questions are in too', () => {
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
    // Of two that go on, the last, as a form's submit is.
    expect(
      wayOnOf(
        `<form><button type="button">Review</button><button type="button">Next</button></form>`,
      ),
    ).toBe('Next');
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
