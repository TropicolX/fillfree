import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { withMotion } from '../../ui/browser-test-motion';
import { SidePanel } from '../SidePanel';
import {
  addingPeople,
  type AddingPeople,
  type Added,
  type Beside,
  type KnownOn,
  type Opened,
  type PersonToAdd,
  type ToAddTo,
} from './adding-people';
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

const FERRY: ToAddTo = { id: 'a1', named: 'Deck Officer at Island Lines', contacts: 0 };
const FREIGHT: ToAddTo = { id: 'a2', named: 'Cargo Planner at Northwind Freight', contacts: 2 };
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

/** Her as a contact on the ferry's application, as she's kept there. */
const ON: KnownOn = {
  id: FERRY.id,
  named: FERRY.named,
  contactId: 'c1',
  person: { name: 'Ama Mensah', headline: 'Met at the port' },
};

/**
 * A stand-in for adding people: the page's address says what it's given, as it is now, and each
 * press, each add and each Undo is answered when the test says.
 */
function peopleOf(beside: Beside | 'unread' = { to: [FERRY, FREIGHT] }) {
  const presses: number[] = [];
  const added: [ToAddTo, PersonToAdd][] = [];
  const off: [string, string][] = [];
  let open: (opened: Opened) => void = () => undefined;
  let add: (answer: Added) => void = () => undefined;
  let takeOff: (is: boolean) => void = () => undefined;
  const people: AddingPeople = {
    beside: () =>
      beside === 'unread' ? Promise.reject(new Error('Closed.')) : Promise.resolve(beside),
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
    takeOff: (id, contactId) => {
      off.push([id, contactId]);
      return new Promise((answer) => {
        takeOff = answer;
      });
    },
  };
  return {
    people,
    presses,
    added,
    off,
    open: (opened: Opened) => {
      open(opened);
    },
    add: (answer: Added) => {
      add(answer);
    },
    takeOff: (is: boolean) => {
      takeOff(is);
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

const state = () => page.getByRole('region', { name: 'add this person.' });
const offer = () => page.getByRole('button', { name: 'Add to an application' });
/** The card once it's hers. */
const hers = () => page.getByRole('region', { name: 'Ama Mensah' });
const chosen = () => hers().getByRole('button', { name: /Application/ });
const addThem = () => page.getByRole('button', { name: 'Add them' });

describe('adding someone from their LinkedIn page', () => {
  it('offers to add them in “Read Easy Apply”’s place, reading nothing until pressed', async () => {
    const { people, presses } = peopleOf();
    draw(`${AMA}?trk=feed`, people);

    await expect.element(offer()).toBeVisible();
    await expect
      .element(state())
      .toMatchTextContent(
        /^add this person\.Their name and headline are read only when you press, and kept on the application you pick\./,
      );
    expect(state().getByRole('button').elements()).toHaveLength(1);
    expect(presses).toEqual([]);
  });

  it('offers nothing with no application to add them to', async () => {
    const { people } = peopleOf({ to: [] });
    draw(AMA, people);

    await expect
      .element(state())
      .toMatchTextContent(
        /^add this person\.Save a job, and you can add the people you find here to it\.$/,
      );
    expect(state().getByRole('button').elements()).toHaveLength(0);
  });

  it('becomes theirs at the press: who they are, which application, and the way back', async () => {
    const { people, presses, open } = peopleOf();
    draw(AMA, people);
    await expect.element(state()).toBeVisible();
    const card = state().element();
    await offer().click();
    await expect.element(page.getByRole('button', { name: 'Reading…' })).toBeVisible();
    expect(presses).toEqual([7]);

    open(OPENED);
    await expect.element(hers().getByRole('heading')).toHaveFocus();
    // One card through all of it, not a card in another's place.
    expect(hers().element()).toBe(card);
    await expect.element(hers()).toMatchTextContent(/^Ama MensahSecond Officer at Island Lines/);
    await expect.element(chosen()).toMatchTextContent('Deck Officer at Island Lines');

    // The keyboard goes from the heading to the application, then "Add them", "Cancel".
    await userEvent.tab();
    await expect.element(chosen()).toHaveFocus();
    await userEvent.tab();
    await expect.element(addThem()).toHaveFocus();
    await userEvent.tab();
    await expect.element(hers().getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('adds them there: the tick and where, the way to it, and Undo', async () => {
    const { people, added, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);

    await addThem().click();
    const pending = hers().getByRole('button', { name: 'Adding…' });
    await expect.element(pending).toBeVisible();
    await pending.click({ force: true });
    expect(added).toEqual([[FERRY, { person: OPENED.person, address: AMA }]]);

    add({ is: 'added', contactId: 'c1' });
    const said = hers().getByRole('status');
    await expect
      .element(said)
      .toMatchTextContent('Added. That’s your first contact on Deck Officer at Island Lines.');
    await expect.element(said).toHaveFocus();
    await expect
      .element(hers().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(
      hers()
        .getByRole('button')
        .elements()
        .map((button) => button.textContent),
    ).toEqual(['Undo']);
  });

  it('says how many contacts the application has now', async () => {
    const { people, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open({ ...OPENED, chosen: FREIGHT });
    await addThem().click();
    add({ is: 'added', contactId: 'c3' });

    await expect
      .element(hers().getByRole('status'))
      .toMatchTextContent('Added. That’s 3 contacts on Cargo Planner at Northwind Freight.');
  });

  it('adds them to another application chosen', async () => {
    const { people, added, open } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);

    await chosen().click();
    await page.getByRole('option', { name: 'Cargo Planner at Northwind Freight' }).click();
    await addThem().click();

    expect(added.map(([to]) => to)).toEqual([FREIGHT]);
  });

  it('starts on the application chosen for them, at the company they work at now', async () => {
    const { people, added, open } = peopleOf();
    draw(AMA, people);
    await offer().click();

    open({ ...OPENED, chosen: FREIGHT });

    await expect.element(chosen()).toMatchTextContent('Cargo Planner at Northwind Freight');
    await addThem().click();
    expect(added.map(([to]) => to)).toEqual([FREIGHT]);
  });

  it('puts the offer back at “Cancel”', async () => {
    const { people, added, open } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);

    await hers().getByRole('button', { name: 'Cancel' }).click();

    await expect.element(state().getByRole('heading')).toHaveFocus();
    await expect.element(offer()).toBeVisible();
    expect(added).toEqual([]);
  });

  describe('with one application to add them to', () => {
    it('says which before the press, which adds them there with nothing to pick', async () => {
      const { people, presses, added, open, add } = peopleOf({ to: [FERRY] });
      draw(AMA, people);
      await expect
        .element(state())
        .toMatchTextContent(
          /^add this person\.Their name and headline are read only when you press, and kept on Deck Officer at Island Lines\.Add them$/,
        );

      await addThem().click();
      await expect.element(page.getByRole('button', { name: 'Adding…' })).toBeVisible();
      expect(presses).toEqual([7]);
      open({ ...OPENED, to: [FERRY] });
      await expect.poll(() => added).toEqual([[FERRY, { person: OPENED.person, address: AMA }]]);
      add({ is: 'added', contactId: 'c1' });
      await expect.element(hers().getByRole('status')).toHaveFocus();
    });

    it('asks which where there’s another by the press', async () => {
      const { people, added, open } = peopleOf({ to: [FERRY] });
      draw(AMA, people);
      await addThem().click();
      open(OPENED);

      await expect.element(chosen()).toMatchTextContent('Deck Officer at Island Lines');
      expect(added).toEqual([]);
    });

    it('says it couldn’t add them on the offer, which stays to try again', async () => {
      const { people, open, added, add, presses } = peopleOf({ to: [FERRY] });
      draw(AMA, people);
      await addThem().click();
      open({ ...OPENED, to: [FERRY] });
      await expect.poll(() => added.length).toBe(1);
      add({ is: 'failed', error: ERRORS.personUnkept, gone: false });

      await expect
        .element(state().getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t add them. Try again.');
      await addThem().click();
      expect(presses).toEqual([7, 7]);
    });

    it('puts the offer back at “Undo”', async () => {
      const { people, off, open, added, add, takeOff } = peopleOf({ to: [FERRY] });
      draw(AMA, people);
      await addThem().click();
      open({ ...OPENED, to: [FERRY] });
      await expect.poll(() => added.length).toBe(1);
      add({ is: 'added', contactId: 'c1' });
      await hers().getByRole('button', { name: 'Undo' }).click();
      expect(off).toEqual([['a1', 'c1']]);
      takeOff(true);

      await expect.element(state().getByRole('heading')).toHaveFocus();
      await expect.element(addThem()).toBeVisible();
    });
  });

  describe('“Undo”', () => {
    it('takes them off and puts the pick back, the same one chosen', async () => {
      const { people, off, open, add, takeOff } = peopleOf();
      draw(AMA, people);
      await offer().click();
      open({ ...OPENED, chosen: FREIGHT });
      await addThem().click();
      add({ is: 'added', contactId: 'c1' });
      await hers().getByRole('button', { name: 'Undo' }).click();
      expect(off).toEqual([['a2', 'c1']]);
      takeOff(true);

      await expect.element(chosen()).toMatchTextContent('Cargo Planner at Northwind Freight');
      await expect.element(hers().getByRole('heading')).toHaveFocus();
      expect(hers().getByRole('status').elements()).toHaveLength(0);
    });

    it('says it couldn’t, and stays to try again', async () => {
      const { people, off, open, add, takeOff } = peopleOf();
      draw(AMA, people);
      await offer().click();
      open(OPENED);
      await addThem().click();
      add({ is: 'added', contactId: 'c1' });
      const undo = hers().getByRole('button', { name: 'Undo' });
      await undo.click();
      takeOff(false);

      await expect
        .element(hers().getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t take them off. Try again.');
      await expect.element(hers()).toMatchTextContent(/Code E316 · Report it/);
      await undo.click();
      expect(off).toHaveLength(2);
      expect(hers().getByRole('alert').elements()).toHaveLength(0);
    });
  });

  describe('someone who’s a contact already', () => {
    it('opens on them as they’re kept, reading nothing', async () => {
      const { people, presses } = peopleOf({ on: ON, to: [] });
      draw(AMA, people);

      await expect
        .element(hers())
        .toMatchTextContent(
          /^Ama MensahMet at the portA contact on Deck Officer at Island Lines\.Open it/,
        );
      await expect
        .element(hers().getByRole('link', { name: 'Open it' }))
        .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
      expect(hers().getByRole('button').elements()).toHaveLength(0);
      expect(presses).toEqual([]);
    });

    it('can be added to another application, from what’s kept of them', async () => {
      const { people, presses, added } = peopleOf({ on: ON, to: [FREIGHT] });
      draw(AMA, people);
      await hers().getByRole('button', { name: 'Add to another application' }).click();

      await expect.element(hers().getByRole('heading')).toHaveFocus();
      await expect.element(chosen()).toMatchTextContent('Cargo Planner at Northwind Freight');
      await addThem().click();
      expect(added).toEqual([[FREIGHT, { person: ON.person, address: AMA }]]);
      expect(presses).toEqual([]);
    });

    it('goes back to them at “Cancel”, the keyboard on their name', async () => {
      const { people } = peopleOf({ on: ON, to: [FREIGHT] });
      draw(AMA, people);
      await hers().getByRole('button', { name: 'Add to another application' }).click();
      await hers().getByRole('button', { name: 'Cancel' }).click();

      await expect.element(hers().getByRole('heading')).toHaveFocus();
      await expect.element(hers()).toMatchTextContent(/A contact on Deck Officer/);
    });

    it('says it couldn’t add them where the only other application is gone', async () => {
      const { people, add } = peopleOf({ on: ON, to: [FREIGHT] });
      draw(AMA, people);
      await hers().getByRole('button', { name: 'Add to another application' }).click();
      await addThem().click();
      add({ is: 'failed', error: ERRORS.personUnkept, gone: true });

      await expect
        .element(hers().getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t add them. Try again.');
      await expect.element(hers()).toMatchTextContent(/A contact on Deck Officer/);
      await expect.element(hers().getByRole('heading')).toHaveFocus();
    });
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
    await expect.element(state()).toMatchTextContent(new RegExp(`Code ${code} · Report it`));
    await offer().click();
    expect(presses).toEqual([7, 7]);
    expect(state().getByRole('alert').elements()).toHaveLength(0);
  });

  it('offers the press, which asks again, where the applications can’t be read', async () => {
    const { people } = peopleOf('unread');
    draw(AMA, people);
    await expect.element(offer()).toBeVisible();
  });

  it('says it couldn’t add them under the buttons, which stay to try again', async () => {
    const { people, added, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);
    await addThem().click();

    add({ is: 'failed', error: ERRORS.personUnkept, gone: false });

    await expect
      .element(hers().getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t add them. Try again.');
    await expect.element(hers()).toMatchTextContent(/Code E313 · Report it/);
    await expect.element(chosen()).toMatchTextContent('Deck Officer at Island Lines');
    await addThem().click();
    expect(added).toHaveLength(2);
    expect(hers().getByRole('alert').elements()).toHaveLength(0);
  });

  it('keeps the one they chose where adding fails', async () => {
    const { people, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open({ ...OPENED, chosen: FREIGHT });
    await addThem().click();
    add({ is: 'failed', error: ERRORS.personUnkept, gone: false });

    await expect.element(hers().getByRole('alert')).toBeVisible();
    await expect.element(chosen()).toMatchTextContent('Cargo Planner at Northwind Freight');
  });

  it('goes from the offer to “Added” and back at “Undo” with nothing between', async () => {
    const db = new AppDb(crypto.randomUUID());
    onTestFinished(async () => {
      db.close();
      await Dexie.delete(db.name);
    });
    await new RecordsRepository(db).create({ title: 'Deck Officer', company: 'Island Lines' });
    const real = addingPeople(db, () => Promise.resolve({ person: OPENED.person, address: AMA }));
    // The applications are read again with them on before the add answers, and without them only
    // well after Undo does: the two orders a slow moment can give.
    let on = false;
    let lag = 0;
    const people: AddingPeople = {
      ...real,
      beside: async (address) => {
        const beside = await real.beside(address);
        await new Promise((done) => setTimeout(done, lag));
        on = beside.on !== undefined;
        return beside;
      },
      add: async (to, them) => {
        const added = await real.add(to, them);
        await vi.waitUntil(() => on);
        await new Promise((done) => setTimeout(done, 50));
        lag = 100;
        return added;
      },
    };
    draw(AMA, people);
    await expect.element(addThem()).toBeVisible();
    const said = new Set<string>();
    const watch = new MutationObserver(() => {
      said.add(
        /A contact on|Added\.|Save a job|read only/u.exec(document.body.textContent)?.[0] ?? '',
      );
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    onTestFinished(() => {
      watch.disconnect();
    });

    await addThem().click();
    await expect.element(hers().getByRole('status')).toMatchTextContent(/^Added\./);
    await hers().getByRole('button', { name: 'Undo' }).click();
    await expect.element(state()).toBeVisible();
    expect(on).toBe(false);
    expect(said).toEqual(new Set(['Added.', 'read only']));
  });

  it('takes an application gone meanwhile off the list, and chooses the next', async () => {
    const { people, open, add } = peopleOf();
    draw(AMA, people);
    await offer().click();
    open(OPENED);
    await addThem().click();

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
    await expect.element(hers()).toBeVisible();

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
    expect(hers().elements()).toHaveLength(0);
  });

  it('keeps “Read Easy Apply” on a job’s page', async () => {
    const { people } = peopleOf();
    draw('https://www.linkedin.com/jobs/view/4100000000/', people);

    await expect.element(page.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
    expect(offer().elements()).toHaveLength(0);
  });

  it('comes on from the right and goes back to the left, its foot moving with it', async () => {
    await withMotion();
    await page.viewport(480, 900);
    onTestFinished(() => page.viewport(414, 896));
    const { people, open, add, takeOff } = peopleOf();
    draw(AMA, people);
    await expect.element(offer()).toBeVisible();
    const card = state().element();
    const animate = vi.spyOn(Element.prototype, 'animate');
    onTestFinished(() => {
      animate.mockRestore();
    });
    /** Where each row new to the card started from since the last press, and if its foot moved. */
    const moved = () => {
      const calls = animate.mock.calls.map(([frames, timing], at) => ({
        row: animate.mock.contexts[at],
        from: Array.isArray(frames) ? frames[0] : undefined,
        part: typeof timing === 'object' ? timing.pseudoElement : undefined,
      }));
      return {
        from: calls.flatMap(({ row, from }) =>
          row instanceof Element && row.parentElement === card ? [from?.['transform']] : [],
        ),
        foot: calls.some(({ row, part }) => row === card && part === '::before'),
      };
    };

    await offer().click();
    animate.mockClear();
    open(OPENED);
    await expect.element(addThem()).toBeVisible();
    // The box in the pill's place; the pill in the room the card makes for it.
    await expect.poll(moved).toEqual({
      from: ['translateX(12px)', 'translateY(4px)'],
      foot: true,
    });

    await addThem().click();
    animate.mockClear();
    add({ is: 'added', contactId: 'c1' });
    await expect.poll(moved).toEqual({
      from: ['translateX(12px)', 'translateX(12px)'],
      foot: true,
    });

    await hers().getByRole('button', { name: 'Undo' }).click();
    animate.mockClear();
    takeOff(true);
    await expect.poll(moved).toEqual({
      from: ['translateX(-12px)', 'translateX(-12px)'],
      foot: true,
    });

    await expect.element(addThem()).toBeVisible();
    animate.mockClear();
    await hers().getByRole('button', { name: 'Cancel' }).click();
    await expect.element(offer()).toBeVisible();
    await expect.poll(moved).toEqual({ from: ['translateX(-12px)'], foot: true });
  });

  it('holds a long name, headline and application inside the card at its narrowest', async () => {
    const { people, add } = peopleOf({
      on: {
        ...ON,
        named:
          'Senior Harbour Operations and Vessel Traffic Coordination Lead at Brightwater Ports',
        person: {
          name: 'Venkatanarasimharajuvaripeta Oyelaran-Featherstonehaugh',
          headline: 'Talent Partner, Marine and Offshore, at Brightwater Ports and Harbours Group',
        },
      },
      to: [FREIGHT],
    });
    draw(AMA, people);
    const card = page.getByRole('region', { name: /^Venkata/ });
    const expectHeld = () => {
      const element = card.element() as HTMLElement;
      for (const width of [288, 448]) {
        element.style.width = `${String(width)}px`;
        expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
      }
    };
    await expect.element(card).toBeVisible();
    expectHeld();

    // And as they're added, where a shorter name's highlighter sweeps in.
    await card.getByRole('button', { name: 'Add to another application' }).click();
    await card.getByRole('button', { name: 'Add them' }).click();
    add({ is: 'added', contactId: 'c9' });
    await expect.element(card.getByRole('status')).toMatchTextContent(/^Added\./);
    expectHeld();
  });
});
