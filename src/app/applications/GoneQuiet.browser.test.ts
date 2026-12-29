import { createElement, createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { KeptInterview } from '../../calendars/kept-interviews';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { ApplicationRecord, type Contact, type Stage, type Step } from '../../tracker/record';
import { keepAnimations, withMotion } from '../../ui/browser-test-motion';
import { Toasts } from '../../ui/components/Toast';
import type { Live } from '../live';
import { shortDay } from '../short-day';
import { ApplicationDetail } from './ApplicationDetail';
import type { ApplicationChanges } from './application-changes';
import type { Reading } from './application-view';
import type { Moving } from './board-moves';
import type { WritingToThem } from './writing-to-them';

/* An application gone quiet, on its page (DESIGN 7, "What's next leads"), over a made-up one. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 25, 9).getTime();
const on = (day: number, hour = 15) => new Date(2026, 11, day, hour).getTime();

/** A day as the text matcher reads it, which takes its no-break spaces for spaces. */
const day = (at: number) => shortDay(at, NOW).replace(/\u00a0/g, ' ');

/** A value that changes as the test says, telling whoever's showing it. */
function changing<T>(first: T) {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    live: {
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      value: () => value,
    } satisfies Live<T>,
    set: (next: T) => {
      value = next;
      for (const each of listeners) each();
    },
  };
}

const AMA: Contact = {
  id: 'c1',
  name: 'Ama Mensah',
  role: 'Recruiter',
  email: 'ama.mensah@northwind.example',
};
const KOFI: Contact = {
  id: 'c2',
  name: 'Kofi Boateng',
  link: 'https://www.linkedin.com/in/kofi-boateng-example/',
};

const step = (id: string, over: Partial<Step> = {}): Step => ({
  id,
  words: 'Send the references',
  at: on(3),
  ...over,
});

const interview = (over: Partial<KeptInterview> = {}): KeptInterview => ({
  uid: 'i1',
  calendarId: 'calendar-1',
  recordId: 'a1',
  title: '',
  start: on(4, 10),
  end: on(4, 11),
  place: '',
  people: [],
  foundAt: on(3),
  ...over,
});

const unused = () => Promise.reject(new Error('Not asked here.'));

/** The page of one sent on 2 December, changed as its board and parts change it. */
function show({
  over = {},
  interviews = [],
}: {
  over?: Partial<ApplicationRecord>;
  /** Its interviews, or "unread" while they aren't read. */
  interviews?: readonly KeptInterview[] | 'unread';
} = {}) {
  let record = ApplicationRecord.parse({
    id: 'a1',
    createdAt: on(1),
    updatedAt: on(2),
    address: 'https://careers.northwind.example/jobs/9',
    title: 'Harbour Pilot',
    company: 'Northwind Freight',
    stage: 'applied',
    by: 'panel',
    sentAt: on(2),
    sentBy: 'person',
    ...over,
  });
  const reading = changing<Reading>({ record });
  const booked = changing<readonly KeptInterview[] | undefined>(
    interviews === 'unread' ? undefined : interviews,
  );
  const keep = (next: Partial<ApplicationRecord>) => {
    record = { ...record, ...next };
    reading.set({ record });
  };
  const moving: Moving = {
    move: vi.fn<Moving['move']>((_id, stage: Stage) => {
      const before = record;
      keep({ stage, moves: [...record.moves, { to: stage, at: NOW }] });
      return Promise.resolve({ before, after: record });
    }),
    putBack: vi.fn<Moving['putBack']>(({ before }) => {
      keep(before);
      return Promise.resolve(true);
    }),
  };
  const add = vi.fn((_id: string, _list: string, item: Omit<Step, 'id'>) => {
    const added = { ...item, id: 'added' };
    keep({ steps: [...record.steps, added] });
    return Promise.resolve(added);
  });
  const changes: ApplicationChanges = {
    note: unused,
    // Only a step is added here.
    add: add as unknown as ApplicationChanges['add'],
    replace: unused,
    take: unused,
    giveBack: unused,
  };
  const writing: WritingToThem = {
    open: () => Promise.resolve({ nothing: true }),
    write: unused,
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const application = () => reading.live;
  const bookedOn = () => booked.live;
  const heading = createRef<HTMLHeadingElement>();
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationDetail, {
          id: 'a1',
          application,
          interviews: bookedOn,
          heading,
          now: NOW,
          moving,
          changes,
          writing,
        }),
        createElement(Toasts),
      ),
    );
  });
  return { moving, booked, keep };
}

const steps = () => page.getByRole('region', { name: 'Next steps' });
const title = () => page.getByRole('heading', { level: 3, name: 'Next steps' });
const quiet = () => steps().getByText(/^Nothing from/u);
const write = () => steps().getByRole('button', { name: 'Write to Ama Mensah' });
const note = () => steps().getByRole('heading', { level: 4, name: 'Write to Ama Mensah' });

describe('an application gone quiet, on its page', () => {
  it('says since when first in “Next steps”, in place of “Nothing next yet.”, with who to write to and a move to Rejected', async () => {
    show({ over: { contacts: [KOFI, AMA] } });

    await expect
      .element(quiet())
      .toHaveTextContent(`Nothing from Northwind Freight since ${day(on(2))}.`);
    await expect.element(write()).toBeVisible();
    await expect.element(steps().getByRole('button', { name: 'Move to Rejected' })).toBeVisible();
    await expect.element(steps().getByText('Nothing next yet.')).not.toBeInTheDocument();
    // What they'd do of their own is under it still.
    const own = steps().getByRole('textbox', { name: 'Add a next step' });
    expect(
      quiet().element().compareDocumentPosition(own.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says nothing of it before two weeks, nor while a step’s left to do, and does with the last one done', async () => {
    show({ over: { sentAt: on(18) } });
    await expect.element(steps().getByText('Nothing next yet.')).toBeVisible();
    await expect.element(quiet()).not.toBeInTheDocument();
    root?.unmount();
    document.body.replaceChildren();

    show({ over: { steps: [step('references')] } });
    await expect
      .element(steps().getByRole('checkbox', { name: 'Send the references' }))
      .toBeVisible();
    await expect.element(quiet()).not.toBeInTheDocument();
    root?.unmount();
    document.body.replaceChildren();

    show({ over: { steps: [step('references', { doneAt: on(5) })] } });
    await expect.element(quiet()).toBeVisible();
  });

  it('counts from its last interview, and waits till they’re read, so one coming is never called quiet', async () => {
    const { booked } = show({ interviews: 'unread' });
    await expect.element(steps()).toBeVisible();
    await expect.element(quiet()).not.toBeInTheDocument();
    await expect
      .element(steps().getByRole('textbox', { name: 'Add a next step' }))
      .not.toBeInTheDocument();

    booked.set([interview({ start: on(29, 10), end: on(29, 11) })]);
    await expect.element(page.getByRole('region', { name: 'Interviews' })).toBeVisible();
    await expect.element(quiet()).not.toBeInTheDocument();

    booked.set([interview()]);
    await expect
      .element(quiet())
      .toHaveTextContent(`Nothing from Northwind Freight since ${day(on(4))}.`);
  });

  it('opens a note in the ways’ place with the keyboard on its heading, and gives the keyboard back as it’s closed', async () => {
    show({ over: { contacts: [AMA] } });

    await userEvent.click(write());
    await expect.element(note()).toHaveFocus();
    // It leads now, by its own title, so the line over it is no longer in bold.
    expect(getComputedStyle(quiet().element()).fontWeight).toBe('400');
    await expect.element(write()).not.toBeInTheDocument();
    await expect
      .element(steps().getByRole('button', { name: 'Move to Rejected' }))
      .not.toBeInTheDocument();
    // The row's own way to write to them is as it was.
    await expect
      .element(page.getByRole('region', { name: 'Contacts' }).getByText('Write to them'))
      .toBeVisible();

    await userEvent.click(steps().getByRole('button', { name: 'Cancel' }));
    await expect.element(note()).not.toBeInTheDocument();
    await expect.element(write()).toHaveFocus();
  });

  it('opens down to its note with what’s under it, so nothing is drawn over the note', async () => {
    await withMotion();
    show({ over: { contacts: [AMA] } });
    await expect.element(write()).toBeVisible();

    const startedOn = keepAnimations();
    await userEvent.click(write());
    await expect.element(note()).toBeVisible();

    const card = quiet().element().closest('[data-glide]');
    await expect
      .poll(
        () =>
          startedOn(card)
            .flatMap((each) =>
              each.effect instanceof KeyframeEffect ? each.effect.getKeyframes() : [],
            )
            .filter((frame) => frame['clipPath'] !== undefined).length,
      )
      .toBe(2);
  });

  it('closes a note as its contact, or their email, goes, leaving the keyboard where it is', async () => {
    const LINA: Contact = { id: 'c3', name: 'Lina Holm', email: 'lina.holm@northwind.example' };
    const { keep } = show({ over: { contacts: [AMA, LINA] } });
    await userEvent.click(write());
    await expect.element(note()).toHaveFocus();
    const field = steps().getByRole('textbox', { name: 'Add a next step' });
    await userEvent.click(field);

    flushSync(() => {
      keep({ contacts: [LINA] });
    });

    await expect.element(steps().getByRole('button', { name: 'Write to Lina Holm' })).toBeVisible();
    await expect.element(note()).not.toBeInTheDocument();
    await expect.element(field).toHaveFocus();
    // Back with "Undo", they're one to write to again, by a press.
    flushSync(() => {
      keep({ contacts: [AMA, LINA] });
    });
    await expect.element(write()).toBeVisible();
    await expect.element(note()).not.toBeInTheDocument();
    flushSync(() => {
      keep({ contacts: [LINA] });
    });

    await userEvent.click(steps().getByRole('button', { name: 'Write to Lina Holm' }));
    const theirs = steps().getByRole('heading', { level: 4, name: 'Write to Lina Holm' });
    await expect.element(theirs).toHaveFocus();
    flushSync(() => {
      keep({ contacts: [{ id: LINA.id, name: LINA.name }] });
    });
    await expect.element(theirs).not.toBeInTheDocument();
    await expect
      .element(steps().getByRole('link', { name: 'Find a recruiter on LinkedIn' }))
      .toBeVisible();
  });

  it('keeps a note open as they add a step, and goes with it, the keyboard on the part’s title', async () => {
    show({ over: { contacts: [AMA] } });
    await userEvent.click(write());
    await expect.element(note()).toHaveFocus();

    await steps().getByRole('textbox', { name: 'Add a next step' }).fill('Chase them on Monday');
    await userEvent.keyboard('{Enter}');
    const added = steps().getByRole('checkbox', { name: 'Chase them on Monday' });
    await expect.element(added).toBeVisible();
    await expect.element(note()).toBeVisible();

    await userEvent.click(steps().getByRole('button', { name: 'Cancel' }));
    await expect.element(quiet()).not.toBeInTheDocument();
    await expect.element(added).toBeVisible();
    await expect.element(title()).toHaveFocus();
  });

  it('moves it to Rejected as “Move” does, the keyboard on the part’s title, and is back with Undo', async () => {
    const { moving } = show({ over: { contacts: [AMA] } });

    await userEvent.click(steps().getByRole('button', { name: 'Move to Rejected' }));

    expect(moving.move).toHaveBeenCalledWith('a1', 'rejected');
    await expect.element(page.getByText('Moved to Rejected.')).toBeVisible();
    await expect.element(quiet()).not.toBeInTheDocument();
    await expect.element(title()).toHaveFocus();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(quiet()).toBeVisible();
  });

  it('leaves the keyboard where they are as it goes from under them', async () => {
    show({ over: { contacts: [AMA] } });
    const field = steps().getByRole('textbox', { name: 'Add a next step' });
    const passed = vi.fn();
    title().element().addEventListener('focus', passed);

    await field.fill('Chase them on Monday');
    await userEvent.keyboard('{Enter}');

    await expect.element(quiet()).not.toBeInTheDocument();
    await expect.element(field).toHaveFocus();
    expect(passed).not.toHaveBeenCalled();
  });

  it('with no one to write to, opens someone’s page on LinkedIn, else a search for a recruiter, else neither', async () => {
    show({ over: { contacts: [KOFI] } });
    const message = steps().getByRole('link', { name: 'Message Kofi Boateng on LinkedIn' });
    await expect.element(message).toHaveAttribute('href', KOFI.link);
    await expect.element(message).toHaveAttribute('target', '_blank');
    await expect.element(message).toHaveAttribute('rel', 'noreferrer');
    root?.unmount();
    document.body.replaceChildren();

    show();
    await expect
      .element(steps().getByRole('link', { name: 'Find a recruiter on LinkedIn' }))
      .toHaveAttribute(
        'href',
        'https://www.linkedin.com/search/results/people/?keywords=Northwind+Freight+recruiter',
      );
    root?.unmount();
    document.body.replaceChildren();

    show({ over: { company: undefined } });
    await expect.element(quiet()).toHaveTextContent(`Nothing from them since ${day(on(2))}.`);
    await expect.element(steps().getByRole('button', { name: 'Move to Rejected' })).toBeVisible();
    await expect.element(steps().getByRole('link')).not.toBeInTheDocument();
  });
});
