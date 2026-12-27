import { afterEach, describe, expect, it } from 'vitest';
import { fieldsOf } from './read';
import { ElementIds } from './snapshot/ids';
import { watchTurns } from './turns';

/*
 * A form of several pages at one address, watched on a real page: another page of it in place of
 * the one read is told of, and nothing else that changes in a form is.
 */

const STILL = 20;

const FIRST = `
  <label for="first">First name</label><input id="first">
  <label for="last">Last name</label><input id="last">
  <label for="email">Email</label><input id="email" type="email">`;
const SECOND = `
  <label for="phone">Phone</label><input id="phone" type="tel">
  <label for="why">Why us?</label><textarea id="why"></textarea>`;

const stopping: (() => void)[] = [];

afterEach(() => {
  for (const stop of stopping.splice(0)) stop();
  document.body.replaceChildren();
});

/** An employer's page on a board, where what's beside the application is known. */
const ON_A_BOARD = 'https://harbour-ferries.teamtailor.com/jobs/4100-fleet-planner';

/**
 * A form on the page, read as the panel reads it, and watched; `turns` counts what's told. The
 * page is at `address`, an employer's own site where that says none.
 */
function watched(
  html: string,
  { read = true, address = 'https://careers.harbour-ferries.example/apply' } = {},
) {
  const form = document.createElement('form');
  form.innerHTML = html;
  document.body.append(form);
  const ids = new ElementIds();
  let turns = 0;
  const watch = watchTurns(document, ids, () => (turns += 1), {
    still: STILL,
    atMost: 200,
    address: () => address,
  });
  stopping.push(watch.stop);
  // The panel's look, begun at time 10 by its clock.
  if (read) watch.read(fieldsOf(document, ids), 10);
  return { form, ids, watch, turns: () => turns };
}

/** Long enough for the page to be still and read again, several times over. */
const settled = () => new Promise((done) => setTimeout(done, STILL * 6));

describe('a job put away on a form that takes them one at a time', () => {
  const WORKABLE = 'https://apply.workable.com/practice-studio/j/4100/apply/';
  const LINE = '<li><div data-ui="group"><dl><dd data-ui="title">Deckhand</dd></dl></div></li>';
  const OPEN = '<li><div data-ui="editor"><label>Title <input id="title"></label></div></li>';
  const withJobs = (rows: string) =>
    `${FIRST}<div data-ui="experience"><ul>${rows}</ul></div><ul class="other"></ul>`;

  it('is told of, though its fields go with nothing in their place', async () => {
    const { form, turns } = watched(withJobs(OPEN), { address: WORKABLE });
    const list = form.querySelector('ul');
    if (list !== null) list.innerHTML = LINE;
    await settled();
    expect(turns()).toBe(1);

    // Once each: opening the next one, or taking one out, is nothing to tell.
    list?.insertAdjacentHTML('afterbegin', OPEN);
    await settled();
    if (list !== null) list.innerHTML = '';
    await settled();
    expect(turns()).toBe(1);
  });

  it('isn’t where a run put it away and read the form after, or on another site', async () => {
    const run = watched(withJobs(OPEN), { address: WORKABLE });
    const list = run.form.querySelector('ul');
    if (list !== null) list.innerHTML = LINE;
    // A run's own read, which says no time.
    run.watch.read(fieldsOf(document, run.ids));
    await settled();
    expect(run.turns()).toBe(0);

    run.form.remove();
    const elsewhere = watched(withJobs(OPEN));
    const other = elsewhere.form.querySelector('ul');
    if (other !== null) other.innerHTML = LINE;
    await settled();
    expect(elsewhere.turns()).toBe(0);
  });
});

describe('another page of the form in place of the one read', () => {
  it('is told of once, when “Next” swaps the questions', async () => {
    const { form, turns } = watched(FIRST);

    form.innerHTML = SECOND;
    await settled();

    expect(turns()).toBe(1);
  });

  it('is told of once the next page is there, when the form empties first while it loads', async () => {
    const { form, turns } = watched(FIRST);

    form.replaceChildren();
    await settled();
    expect(turns()).toBe(0);

    form.innerHTML = SECOND;
    await settled();
    expect(turns()).toBe(1);
  });

  it('is told of when the page read is hidden and the next one shown', async () => {
    const { form, turns } = watched(
      `<div id="one">${FIRST}</div><div id="two" hidden>${SECOND}</div>`,
    );

    form.querySelector('#one')?.setAttribute('hidden', '');
    form.querySelector('#two')?.removeAttribute('hidden');
    await settled();

    expect(turns()).toBe(1);
  });

  it('is told of each time, back and forth', async () => {
    const { form, watch, ids, turns } = watched(FIRST);

    form.innerHTML = SECOND;
    await settled();
    // The panel looks again, as the turn makes it.
    watch.read(fieldsOf(document, ids), 20);
    form.innerHTML = FIRST;
    await settled();

    expect(turns()).toBe(2);
  });

  it('is told of when the next page shows beside the last for a moment before the last goes, as in a slide', async () => {
    const { form, turns } = watched(FIRST);

    form.insertAdjacentHTML('beforeend', SECOND);
    await settled();
    expect(turns()).toBe(0);

    for (const id of ['first', 'last', 'email']) {
      form.querySelector(`[for="${id}"]`)?.remove();
      form.querySelector(`#${id}`)?.remove();
    }
    await settled();
    expect(turns()).toBe(1);
  });

  it('is told of when a form comes where the page read had none', async () => {
    const { form, turns } = watched('<p>Apply for this job</p>');

    form.innerHTML = FIRST;
    await settled();

    expect(turns()).toBe(1);
  });

  it('is told of when a form comes beside a box of a board’s own, which stays', async () => {
    const box = '<label for="staff">Your work email</label><input id="staff">';
    const { form, turns } = watched(box, { address: ON_A_BOARD });
    const opened = document.createElement('form');
    opened.innerHTML = `${FIRST}<button>Submit application</button>`;

    form.after(opened);
    await settled();

    expect(turns()).toBe(1);
  });

  it('is told of on an employer’s site whose tick and “Next” are in a form of their own', async () => {
    const next = document.createElement('form');
    next.innerHTML = '<label><input type="checkbox"> I agree</label><button>Next</button>';
    document.body.append(next);
    const { form, turns } = watched(FIRST);

    form.innerHTML = SECOND;
    await settled();

    expect(turns()).toBe(1);
  });
});

describe('a frame that came after the panel looked', () => {
  /** A frame's page, watched from nothing, as one no look of the panel's has read. */
  function arrived(html: string) {
    const { form, watch, turns } = watched(html, { read: false });
    watch.fromNothing();
    return { form, watch, turns };
  }

  it('tells of its form, there as it starts or come since', async () => {
    const there = arrived(FIRST);
    await settled();
    expect(there.turns()).toBe(1);
    for (const stop of stopping.splice(0)) stop();
    document.body.replaceChildren();

    const coming = arrived('<p>Loading the application</p>');
    await settled();
    expect(coming.turns()).toBe(0);
    coming.form.innerHTML = FIRST;
    await settled();
    expect(coming.turns()).toBe(1);
  });

  it('tells nothing where the panel has read it already, or it holds no form', async () => {
    const { watch, turns } = watched(FIRST);
    watch.fromNothing();
    await settled();
    expect(turns()).toBe(0);
    for (const stop of stopping.splice(0)) stop();
    document.body.replaceChildren();

    const empty = arrived('<p>Thanks for your interest.</p>');
    await settled();
    expect(empty.turns()).toBe(0);
  });
});

describe('reads that come late, and reads that come since', () => {
  it('a read of the next page by a look the panel dropped doesn’t hide the change', async () => {
    // As a page loads the panel looks several times, keeps the newest look and drops the
    // others; one begun before the newest may read the page after it turned.
    const { form, watch, ids, turns } = watched(FIRST);

    form.innerHTML = SECOND;
    watch.read(fieldsOf(document, ids), 5);
    await settled();

    expect(turns()).toBe(1);
  });

  it('a form the panel has read since it came, after a first read found none, is no turn', async () => {
    // A board's frame can be read before its form is drawn; the panel's newer look reads it.
    const { form, watch, ids, turns } = watched('<p>Loading…</p>');

    form.innerHTML = FIRST;
    watch.read(fieldsOf(document, ids), 20);
    await settled();
    // A run fills it, and the page changes as it does.
    form.querySelector('#first')?.setAttribute('class', 'filled');
    await settled();

    expect(turns()).toBe(0);
  });

  it('a read that says no time, as a run’s does, isn’t a look and doesn’t hide the change', async () => {
    // The person presses "Next" while a run is reading the page.
    const { form, watch, ids, turns } = watched(FIRST);

    form.innerHTML = SECOND;
    watch.read(fieldsOf(document, ids));
    await settled();

    expect(turns()).toBe(1);
  });
});

describe('what changes in a form and isn’t another page', () => {
  it('a question added under an answer, as a follow-up', async () => {
    const { form, turns } = watched(FIRST);

    form.insertAdjacentHTML('beforeend', '<label for="more">Tell us more</label><input id="more">');
    await settled();

    expect(turns()).toBe(0);
  });

  it('a board’s own field left alone as the form goes, once it’s sent', async () => {
    const search = document.createElement('form');
    search.innerHTML = '<input aria-label="Search jobs">';
    document.body.append(search);
    const { form, turns } = watched(`${FIRST}<button>Submit application</button>`, {
      address: ON_A_BOARD,
    });

    form.innerHTML = '<p>Thank you for applying.</p>';
    await settled();
    expect(turns()).toBe(0);

    // Another form in its place is still told of, and what came beside it is no turn after.
    search.innerHTML = '<input aria-label="Search the site">';
    form.innerHTML = `${SECOND}<button>Submit application</button>`;
    await settled();
    form.innerHTML = '<p>Thank you for applying.</p>';
    await settled();
    expect(turns()).toBe(1);
  });

  it('a question added to the second of an employer’s two forms, which then has the most', async () => {
    const first = document.createElement('form');
    first.innerHTML = FIRST;
    document.body.append(first);
    const { form, turns } = watched(`${SECOND}<input aria-label="Notice period">`);

    form.append(Object.assign(document.createElement('input'), { ariaLabel: 'Which one?' }));
    await settled();

    expect(turns()).toBe(0);
  });

  it('a question added beside more of a board’s own fields than the form has', async () => {
    const search = document.createElement('form');
    search.innerHTML =
      '<input aria-label="Search"><input aria-label="Town"><input aria-label="Team">';
    document.body.append(search);
    const { form, turns } = watched(`${SECOND}<button>Submit application</button>`, {
      address: ON_A_BOARD,
    });
    search.innerHTML = '';

    form.prepend(Object.assign(document.createElement('input'), { ariaLabel: 'Which one?' }));
    await settled();

    expect(turns()).toBe(0);
  });

  it('a list opened, its choices drawn', async () => {
    const { form, turns } = watched(
      `${FIRST}<label for="where">Where?</label><input id="where" role="combobox" aria-controls="places">`,
    );

    form.insertAdjacentHTML(
      'beforeend',
      '<ul id="places" role="listbox"><li role="option">Oslo</li><li role="option">Bergen</li></ul>',
    );
    await settled();

    expect(turns()).toBe(0);
  });

  it('a board’s own fields beside the form, come or gone', async () => {
    const { turns } = watched(`${FIRST}<button>Submit application</button>`, {
      address: ON_A_BOARD,
    });
    const search = document.createElement('form');
    search.innerHTML = '<input aria-label="Search jobs"><input aria-label="Town">';

    document.body.prepend(search);
    await settled();
    search.innerHTML = '<input aria-label="Search the site"><input aria-label="Team">';
    await settled();
    search.remove();
    await settled();

    expect(turns()).toBe(0);
  });

  it('fields gone with nothing in their place', async () => {
    const { form, turns } = watched(FIRST);

    form.replaceChildren();
    await settled();

    expect(turns()).toBe(0);
  });

  it('half the fields swapped, as a question changed for another by an answer', async () => {
    const { form, turns } = watched(
      '<label for="a">Country</label><input id="a"><label for="b">State</label><input id="b">',
    );

    form.querySelector('[for="b"]')?.replaceWith(document.createElement('span'));
    form
      .querySelector('#b')
      ?.replaceWith(
        Object.assign(document.createElement('input'), { id: 'c', ariaLabel: 'Province' }),
      );
    await settled();

    expect(turns()).toBe(0);
  });
});

describe('when nothing is told', () => {
  it('before fillfree has read the page', async () => {
    const { form, turns } = watched(FIRST, { read: false });

    form.innerHTML = SECOND;
    await settled();

    expect(turns()).toBe(0);
  });

  it('once the watch is stopped', async () => {
    const { form, watch, turns } = watched(FIRST);

    watch.stop();
    form.innerHTML = SECOND;
    await settled();

    expect(turns()).toBe(0);
  });
});
