import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { elementOf } from '../agent/view';
import { heldOn } from '../tracker/held';
import { type HandSendsLine, watchHandSends } from './hand-sends';
import { snapshotOf } from './snapshot/fields';
import { ElementIds } from './snapshot/ids';

/*
 * The person's own send of an application, heard on a real page as fillfree's script on a
 * board's page hears it: presses made through the browser as a person's are, and clicks a script
 * makes, which aren't theirs.
 */

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.replaceChildren();
  document.title = '';
});

/** A form read as holding nothing. */
const NOTHING = () => ({ documents: [], answers: [] });

/** Looks every 20 milliseconds, for at most a second. */
const QUICK = { step: 20, wait: 1000 };

/** A line to the background that keeps what it's told, with a press before this page or none. */
function line(watchFor = 0) {
  const told: string[] = [];
  const pressedAt: unknown[] = [];
  const to: HandSendsLine = {
    pressed: (at) => {
      told.push('pressed');
      pressedAt.push(at);
      return Promise.resolve();
    },
    watchFor: () => Promise.resolve(watchFor),
    went: () => {
      told.push('went');
      return Promise.resolve();
    },
  };
  return { to, told, pressedAt };
}

/** A form whose site takes its submit itself, as a board's does, with the buttons given. */
function form(buttons = '<button type="submit">Submit application</button>') {
  document.body.innerHTML = `<form><label>Email <input name="email"></label>${buttons}</form>`;
  document.querySelector('form')?.addEventListener('submit', (event) => {
    event.preventDefault();
  });
}

/** The page saying something in a heading of its own. */
function says(words: string) {
  const heading = document.createElement('h1');
  heading.textContent = words;
  document.body.append(heading);
}

const settle = () => new Promise((done) => setTimeout(done, 100));

describe('the person’s own send', () => {
  it('tells of their press of a send, then of the page saying it went, once', async () => {
    form();
    document.title = 'Harbour Pilot at Practice Studio';
    const { to, told, pressedAt } = line();
    stop = watchHandSends(document, to, NOTHING, QUICK);

    await userEvent.click(page.getByRole('button', { name: 'Submit application' }));
    expect(pressedAt[0]).toEqual({
      address: location.href,
      title: 'Harbour Pilot at Practice Studio',
      documents: [],
      answers: [],
    });
    says('Thank you for applying!');

    await vi.waitFor(() => {
      expect(told).toContain('went');
    });
    await settle();
    expect(told.filter((each) => each === 'went')).toHaveLength(1);
  });

  it('gives what the form held at the press, as the script reads it, no password with it', async () => {
    form(`<label>Password <input type="password" name="password"></label>
      <label><input type="checkbox" name="news"> Send me news</label>
      <button type="submit">Submit application</button>`);
    const ids = new ElementIds();
    const { to, pressedAt } = line();
    stop = watchHandSends(
      document,
      to,
      () => heldOn(snapshotOf(document, ids).map(elementOf)),
      QUICK,
    );

    await userEvent.type(page.getByLabelText('Email'), 'alex.rivera@example.com');
    await userEvent.type(page.getByLabelText('Password'), 'harbour-light-42');
    await userEvent.click(page.getByRole('button', { name: 'Submit application' }));
    // Read at the press: what's typed after it isn't what went.
    await userEvent.type(page.getByLabelText('Email'), 'x');

    expect(pressedAt[0]).toMatchObject({
      documents: [],
      answers: [{ question: 'Email', answer: 'alex.rivera@example.com' }],
    });
  });

  it('hears a send pressed from the keyboard or on its words, and one outside a form', async () => {
    form(`<button type="submit">Send <span>application</span></button>`);
    const { to, told } = line();
    stop = watchHandSends(document, to, NOTHING, QUICK);

    document.querySelector('button')?.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(page.getByText('application', { exact: true }));
    document.body.innerHTML = `<div><button>Submit Application</button></div>`;
    await userEvent.click(page.getByRole('button', { name: 'Submit Application' }));

    expect(told).toEqual(['pressed', 'pressed', 'pressed']);
  });

  it('takes no click a script makes, nor a press of a button that doesn’t send', async () => {
    form(`<button type="button">Save and Continue</button>
      <button type="submit">Submit application</button>
      <nav><button>Submit a referral</button></nav>`);
    const { to, told } = line();
    stop = watchHandSends(document, to, NOTHING, QUICK);

    // As the agent presses one: a click the browser marks as a script's.
    document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await userEvent.click(page.getByRole('button', { name: 'Save and Continue' }));
    await userEvent.click(page.getByRole('button', { name: 'Submit a referral' }));
    await userEvent.click(page.getByLabelText('Email'));
    says('Thank you for applying!');
    await settle();

    expect(told).toEqual([]);
  });

  it('says nothing of words that were on the page at the press', async () => {
    form();
    says('Thanks for your application');
    const { to, told } = line();
    stop = watchHandSends(document, to, NOTHING, QUICK);

    await userEvent.click(page.getByRole('button', { name: 'Submit application' }));
    await settle();

    expect(told).toEqual([]);
  });

  it('watches a page after a press before it in its tab, for what’s left of the wait', async () => {
    says('Application submitted');
    const { to, told } = line(500);

    stop = watchHandSends(document, to, NOTHING, QUICK);

    await vi.waitFor(() => {
      expect(told).toEqual(['went']);
    });
  });

  it('stops looking once the wait is up, and with no press before it', async () => {
    form();
    const late = line();
    stop = watchHandSends(document, late.to, NOTHING, { step: 20, wait: 100 });
    await userEvent.click(page.getByRole('button', { name: 'Submit application' }));
    await new Promise((done) => setTimeout(done, 200));
    says('Thank you for applying!');
    await settle();
    expect(late.told).toEqual(['pressed']);
    stop();

    const none = line(0);
    stop = watchHandSends(document, none.to, NOTHING, QUICK);
    await settle();
    expect(none.told).toEqual([]);
  });
});
