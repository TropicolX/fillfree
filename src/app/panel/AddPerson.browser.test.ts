import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { SidePanel } from '../SidePanel';
import type { AddingPeople, Added, Opened, PersonToAdd, ToAddTo } from './adding-people';
import type { Application, Seen } from './application';

/* Adding a made-up person whose LinkedIn page is open beside the panel to an application. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';
const AMA = 'https://www.linkedin.com/in/ama-mensah/';

const FERRY: ToAddTo = { id: 'a1', named: 'Deck Officer at Island Lines', links: [] };
const FREIGHT: ToAddTo = { id: 'a2', named: 'Cargo Planner at Northwind Freight', links: [] };
const OPENED: Extract<Opened, { is: 'card' }> = {
  is: 'card',
  person: { name: 'Ama Mensah', headline: 'Second Officer at Island Lines' },
  address: AMA,
  to: [FERRY, FREIGHT],
  chosen: FERRY,
};

function beside(seen: Seen) {
  return {
    seen: () => seen,
    subscribe: () => () => undefined,
    start: () => () => undefined,
    stop: () => undefined,
    readHere: () => Promise.resolve(),
  } as unknown as Application;
}

/** A stand-in for adding people: each press and each add answered when the test says. */
function peopleOf(any = true) {
  const presses: number[] = [];
  const added: [ToAddTo, PersonToAdd][] = [];
  let open: (opened: Opened) => void = () => undefined;
  let add: (answer: Added) => void = () => undefined;
  const people: AddingPeople = {
    any: () => Promise.resolve(any),
    open: (tabId) => {
      presses.push(tabId);
      return new Promise((answer) => {
        open = answer;
      });
    },
    add: (to, them) => {
      added.push([to, them]);
      return new Promise((answer) => {
        add = answer;
      });
    },
  };
  return {
    people,
    presses,
    added,
    open: (opened: Opened) => {
      open(opened);
    },
    add: (answer: Added) => {
      add(answer);
    },
  };
}

const draw = (at: string, people: AddingPeople) => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, {
          application: beside({ is: 'ask', tabId: 7, page: at }),
          people,
          onAddResume: () => undefined,
        }),
      ),
    );
  });
};

const state = () => page.getByRole('region', { name: /^on LinkedIn, you/ });
const offer = () => page.getByRole('button', { name: 'Add to an application' });
const card = () => page.getByRole('region', { name: 'Add to an application' });
const done = () => page.getByRole('region', { name: 'Added to an application' });
const chosen = () => card().getByRole('button', { name: /Application/ });

describe('adding someone from their LinkedIn page', () => {
  it('offers to add them in “Read Easy Apply”’s place, reading nothing until pressed', async () => {
    const { people, presses } = peopleOf();
    draw(`${AMA}?trk=feed`, people);

    await expect.element(offer()).toBeVisible();
    await expect
      .element(state())
      .toMatchTextContent(
        /fillfree reads a page here only when you ask\. Add this person to an application to keep them as a contact\./,
      );
    expect(state().getByRole('button').elements()).toHaveLength(1);
    expect(presses).toEqual([]);
  });

  it('offers nothing with no application to add them to', async () => {
    const { people } = peopleOf(false);
    draw(AMA, people);

    await expect
      .element(state())
      .toMatchTextContent(
        /fillfree reads a page here only when you ask\. Save a job, and you can add the people you find here to it\./,
      );
    expect(state().getByRole('button').elements()).toHaveLength(0);
  });

  it('shows who they are and the most recently changed application, and adds them there', async () => {
    const { people, presses, added, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    await expect.element(page.getByRole('button', { name: 'Reading…' })).toBeVisible();
    expect(presses).toEqual([7]);

    open(OPENED);
    await expect.element(card().getByRole('heading')).toHaveFocus();
    await expect.element(card()).toMatchTextContent(/Ama Mensah/);
    await expect.element(card()).toMatchTextContent(/Second Officer at Island Lines/);
    await expect.element(chosen()).toMatchTextContent('Deck Officer at Island Lines');
    expect(state().elements()).toHaveLength(0);

    // The keyboard goes from the heading to the application, then "Add them", "Cancel".
    await userEvent.tab();
    await expect.element(chosen()).toHaveFocus();
    await userEvent.tab();
    await expect.element(card().getByRole('button', { name: 'Add them' })).toHaveFocus();
    await userEvent.tab();
    await expect.element(card().getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await card().getByRole('button', { name: 'Add them' }).click();
    const pending = card().getByRole('button', { name: 'Adding…' });
    await expect.element(pending).toBeVisible();
    await pending.click({ force: true });
    expect(added).toEqual([[FERRY, { person: OPENED.person, address: AMA }]]);

    add({ is: 'added' });
    // Its heading says it's done, and the line where, in a contact's own words.
    const said = done().getByRole('status');
    await expect
      .element(said)
      .toMatchTextContent('Ama Mensah is a contact on Deck Officer at Island Lines.');
    await expect.element(said).toHaveFocus();
    expect(card().elements()).toHaveLength(0);
    await expect
      .element(done().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(
      done()
        .getByRole('button', { name: /Application/ })
        .elements(),
    ).toHaveLength(0);

    await done().getByRole('button', { name: 'Done' }).click();
    await expect.element(state().getByRole('heading')).toHaveFocus();
    await expect.element(offer()).toBeVisible();
  });

  it('adds them to another application chosen', async () => {
    const { people, added, open } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);

    await chosen().click();
    await page.getByRole('option', { name: 'Cargo Planner at Northwind Freight' }).click();
    await card().getByRole('button', { name: 'Add them' }).click();

    expect(added.map(([to]) => to)).toEqual([FREIGHT]);
  });

  it('starts on the application chosen for them, at the company they work at now', async () => {
    const { people, added, open } = peopleOf();
    draw(AMA, people);
    await offer().click();

    open({ ...OPENED, chosen: FREIGHT });

    await expect.element(chosen()).toMatchTextContent('Cargo Planner at Northwind Freight');
    await card().getByRole('button', { name: 'Add them' }).click();
    expect(added.map(([to]) => to)).toEqual([FREIGHT]);
  });

  it('says they’re a contact there already, over the way to them in the button’s place', async () => {
    const { people, open } = peopleOf();
    draw(AMA, people);
    await offer().click();
    const known = { ...FERRY, links: [AMA] };
    open({ ...OPENED, to: [known, FREIGHT], chosen: known });

    const already = card().getByRole('status');
    await expect
      .element(already)
      .toMatchTextContent(/^Ama Mensah is a contact on Deck Officer at Island Lines\./);
    await expect
      .element(card().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(card().getByRole('button', { name: 'Add them' }).elements()).toHaveLength(0);

    await chosen().click();
    await page.getByRole('option', { name: 'Cargo Planner at Northwind Freight' }).click();
    await expect.element(card().getByRole('button', { name: 'Add them' })).toBeVisible();
    expect(card().getByRole('status').elements()).toHaveLength(0);
  });

  it('puts the state back at “Cancel”', async () => {
    const { people, added, open } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);

    await card().getByRole('button', { name: 'Cancel' }).click();

    await expect.element(state().getByRole('heading')).toHaveFocus();
    await expect.element(offer()).toBeVisible();
    expect(added).toEqual([]);
  });

  it.each([
    ['E312', ERRORS.personUnread],
    ['E311', ERRORS.personUnfound],
    ['E314', ERRORS.personUnlisted],
  ])('says %s’s words under the button, which stays to try again', async (code, error) => {
    const { people, presses, open } = peopleOf();
    draw(AMA, people);
    await offer().click();

    open({ is: 'failed', error });

    await expect.element(state().getByRole('alert')).toHaveTextContent(error.words);
    await expect.element(state()).toMatchTextContent(new RegExp(`code ${code} · report it`));
    await offer().click();
    expect(presses).toEqual([7, 7]);
    expect(state().getByRole('alert').elements()).toHaveLength(0);
  });

  it('says there’s nowhere to add them where none is left at the press', async () => {
    const { people, open } = peopleOf();
    draw(AMA, people);
    await offer().click();

    open({ is: 'none' });

    await expect.element(state()).toMatchTextContent(/Save a job, and you can add the people/);
    await expect.element(state().getByRole('heading')).toHaveFocus();
    expect(state().getByRole('button').elements()).toHaveLength(0);
  });

  it('says it couldn’t add them under the buttons, which stay to try again', async () => {
    const { people, added, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);
    await card().getByRole('button', { name: 'Add them' }).click();

    add({ is: 'failed', error: ERRORS.personUnkept, gone: false });

    await expect
      .element(card().getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t add them. Try again.');
    await expect.element(card()).toMatchTextContent(/Code E313 · Report it/);
    await expect.element(chosen()).toMatchTextContent('Deck Officer at Island Lines');
    await card().getByRole('button', { name: 'Add them' }).click();
    expect(added).toHaveLength(2);
    expect(card().getByRole('alert').elements()).toHaveLength(0);
  });

  it('takes an application gone meanwhile off the list, and chooses the next', async () => {
    const { people, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);
    await card().getByRole('button', { name: 'Add them' }).click();

    add({ is: 'failed', error: ERRORS.personUnkept, gone: true });

    await expect.element(chosen()).toMatchTextContent('Cargo Planner at Northwind Freight');
    await chosen().click();
    expect(page.getByRole('option').elements()).toHaveLength(1);
  });

  it('starts afresh on another person’s page', async () => {
    const { people, open } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);
    await expect.element(card()).toBeVisible();

    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, {
          application: beside({
            is: 'ask',
            tabId: 7,
            page: 'https://www.linkedin.com/in/kofi-asante/',
          }),
          people,
          onAddResume: () => undefined,
        }),
      ),
    );

    await expect.element(offer()).toBeVisible();
    expect(card().elements()).toHaveLength(0);
  });

  it('keeps “Read Easy Apply” on a job’s page', async () => {
    const { people } = peopleOf();
    draw('https://www.linkedin.com/jobs/view/4100000000/', people);

    await expect.element(page.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
    expect(offer().elements()).toHaveLength(0);
  });
});
