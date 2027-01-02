import { createElement, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Contact } from '../../tracker/record';
import type { Taken } from '../../tracker/records-repository';
import { Toasts } from '../../ui/components/Toast';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import type { ApplicationChanges } from './application-changes';
import { Contacts } from './Contacts';
import type { WritingToThem } from './writing-to-them';

/* The people on an application, on its page, over a made-up application's contacts. */

/** What's logged as each test runs, with the cause's words as the logger passes an error on. */
let logged: { level: LogLevel; message: string; cause?: unknown }[] = [];
const restoreLog = setLogSink((level, message, details) => {
  const [cause] = details;
  logged.push({
    level,
    message,
    ...(typeof cause === 'object' && cause !== null && 'message' in cause
      ? { cause: cause.message }
      : {}),
  });
});
afterAll(restoreLog);

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  logged = [];
  document.body.replaceChildren();
});

type Add = (
  id: string,
  list: 'contacts',
  item: Omit<Contact, 'id'>,
) => Promise<Contact | undefined>;

type Replace = (id: string, list: 'contacts', item: Contact) => Promise<boolean>;
type Take = (
  id: string,
  list: 'contacts',
  itemId: string,
) => Promise<Taken<'contacts'> | undefined>;
type GiveBack = (taken: Taken<'contacts'>) => Promise<boolean>;

/** A way for one of the store's changes to work, given what's kept and how to change it. */
type Way<F> = (kept: () => Contact[], set: (next: Contact[]) => void) => F;

/**
 * Its contacts, kept as the record would keep them and shown again as they change, as the page's
 * reading does, with the page's toasts; each change may be given its own way to fail.
 */
function show({
  contacts = [],
  add,
  replace,
  take,
  giveBack,
  writing,
}: {
  contacts?: readonly Contact[];
  /** Writing to them from their rows, where it's offered. */
  writing?: WritingToThem;
  add?: Way<Add>;
  replace?: Way<Replace>;
  take?: Way<Take>;
  giveBack?: Way<GiveBack>;
} = {}) {
  let kept = [...contacts];
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const set = (next: Contact[]) => {
    kept = next;
    for (const each of listeners) each();
  };
  let made = 0;
  const adding = vi.fn<Add>(
    add?.(() => kept, set) ??
      ((_id, _list, item) => {
        made += 1;
        const added = { ...item, id: `new-${String(made)}` };
        set([...kept, added]);
        return Promise.resolve(added);
      }),
  );
  const replacing = vi.fn<Replace>(
    replace?.(() => kept, set) ??
      ((_id, _list, item) => {
        set(kept.map((each) => (each.id === item.id ? item : each)));
        return Promise.resolve(true);
      }),
  );
  const taking = vi.fn<Take>(
    take?.(() => kept, set) ??
      ((id, list, itemId) => {
        const index = kept.findIndex((each) => each.id === itemId);
        const item = kept[index];
        if (item === undefined) return Promise.resolve(undefined);
        set(kept.filter((each) => each.id !== itemId));
        return Promise.resolve({ id, list, item, index });
      }),
  );
  const givingBack = vi.fn<GiveBack>(
    giveBack?.(() => kept, set) ??
      (({ item, index }) => {
        set([...kept.slice(0, index), item, ...kept.slice(index)]);
        return Promise.resolve(true);
      }),
  );
  const changes = {
    add: adding,
    replace: replacing,
    take: taking,
    giveBack: givingBack,
  } as unknown as Pick<ApplicationChanges, 'add' | 'replace' | 'take' | 'giveBack'>;
  function Shown() {
    const now = useSyncExternalStore(subscribe, () => kept);
    return createElement(Contacts, { id: 'a1', contacts: now, changes, writing });
  }
  const host = document.createElement('div');
  host.style.width = '600px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement('section', { 'aria-label': 'Contacts' }, createElement(Shown)),
        createElement(Toasts),
      ),
    );
  });
  return { add: adding, replace: replacing, take: taking, giveBack: givingBack };
}

const ADA: Contact = {
  id: 'ada',
  name: 'Ada Okafor',
  role: 'Recruiter',
  email: 'ada@northwind.example',
  phone: '+44 20 7946 0000',
  link: 'https://www.linkedin.com/in/ada-okafor/',
};

const opener = () => page.getByRole('button', { name: 'Add a contact' });
const named = (label: string) => page.getByRole('textbox', { name: label, exact: true });
const menu = (name: string) => page.getByRole('button', { name: `More: ${name}` });
/** Picks Edit or Delete from a contact's menu, as a person does with the pointer. */
const pick = async (name: string, action: 'Edit' | 'Delete') => {
  await menu(name).click();
  await page.getByRole('menuitem', { name: action }).click();
};
const BEN: Contact = { id: 'ben', name: 'Ben Hale', role: 'Hiring manager' };
const CHI: Contact = { id: 'chi', name: 'Chi Eze', email: 'chi@northwind.example' };

describe('an application’s contacts', () => {
  it('shows each with what they do, and a link for each way to reach them', async () => {
    show({ contacts: [ADA, { id: 'ben', name: 'Ben Hale', phone: 'ask at the desk' }] });

    await expect.element(page.getByText('Ada Okafor')).toBeVisible();
    await expect.element(page.getByText('Recruiter')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'ada@northwind.example' }))
      .toHaveAttribute('href', 'mailto:ada@northwind.example');
    await expect
      .element(page.getByRole('link', { name: '+44 20 7946 0000' }))
      .toHaveAttribute('href', 'tel:+442079460000');
    const site = page.getByRole('link', { name: 'linkedin.com/in/ada-okafor' });
    await expect.element(site).toHaveAttribute('href', 'https://www.linkedin.com/in/ada-okafor/');
    await expect.element(site).toHaveAttribute('target', '_blank');
    await expect.element(site).toHaveAttribute('rel', 'noreferrer');
    // A phone that can't be called is shown as it was written, named, not as a link.
    await expect.element(page.getByText('Phone: ask at the desk')).toBeVisible();
    expect(page.getByRole('link').elements()).toHaveLength(3);
  });

  it('says there are none yet, with "Add a contact" under it', async () => {
    show();

    await expect
      .element(page.getByText('No contacts yet. Add the people you hear from, like a recruiter.'))
      .toBeVisible();
    await expect.element(opener()).toBeVisible();
  });

  it('adds one from a form in the button’s place, focus going back to the button', async () => {
    const { add } = show({ contacts: [ADA] });

    await opener().click();
    await expect.element(named('Name')).toHaveFocus();
    await expect.element(opener()).not.toBeInTheDocument();
    await expect
      .element(named('Role'))
      .toHaveAccessibleDescription('Like recruiter or hiring manager.');
    await expect
      .element(named('Link'))
      .toHaveAccessibleDescription('Their LinkedIn or another page about them.');

    await userEvent.type(named('Name'), '  Ben Hale ');
    await named('Role').fill('Hiring manager');
    await named('Email').fill('ben@northwind.example');
    await named('Link').fill('northwind.example/people/ben');
    await page.getByRole('button', { name: 'Save contact' }).click();

    await expect.element(page.getByText('Ben Hale')).toBeVisible();
    expect(add).toHaveBeenCalledWith('a1', 'contacts', {
      name: 'Ben Hale',
      role: 'Hiring manager',
      email: 'ben@northwind.example',
      link: 'https://northwind.example/people/ben',
    });
    await expect.element(opener()).toHaveFocus();
    await expect.element(named('Name')).not.toBeInTheDocument();
  });

  it('saves with Enter, and keeps nothing with Cancel or Escape, focus back on the button', async () => {
    const { add } = show();

    await opener().click();
    await named('Name').fill('Ben Hale');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(opener()).toHaveFocus();

    await opener().click();
    await named('Name').fill('Ben Hale');
    await userEvent.keyboard('{Escape}');
    await expect.element(opener()).toHaveFocus();
    expect(add).not.toHaveBeenCalled();

    await opener().click();
    await userEvent.type(named('Name'), 'Ben Hale{Enter}');
    await expect.element(page.getByText('Ben Hale')).toBeVisible();
    await expect.element(opener()).toHaveFocus();
  });

  it('says what’s wrong under each field, focusing the first, and keeps nothing', async () => {
    const { add } = show();

    await opener().click();
    await named('Email').fill('ben at northwind');
    await named('Link').fill('my page');
    await page.getByRole('button', { name: 'Save contact' }).click();

    await expect.element(named('Name')).toHaveAccessibleDescription('Write their name.');
    await expect.element(named('Name')).toHaveFocus();
    await expect
      .element(named('Email'))
      .toHaveAccessibleDescription('Write an email address, like ada@example.com.');
    await expect
      .element(named('Link'))
      .toHaveAccessibleDescription('Write a web address, like example.com/ada.');
    expect(add).not.toHaveBeenCalled();

    await named('Name').fill('Ben Hale');
    await named('Email').fill('ben@northwind.example');
    await named('Link').fill('');
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText('Ben Hale')).toBeVisible();
  });

  it('opens a contact that can’t be kept again with what was written, saying so with its code', async () => {
    let failing = true;
    show({
      add: (kept, set) => (_id, _list, item) => {
        if (failing) return Promise.reject(new Error('The disk is full.'));
        const added = { ...item, id: 'later' };
        set([...kept(), added]);
        return Promise.resolve(added);
      },
    });

    await opener().click();
    await named('Name').fill('Ben Hale');
    await named('Phone').fill('020 7946 0001');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that contact. Try again.');
    await expectReportIt('E161', 'applications');
    await expect.element(named('Name')).toHaveValue('Ben Hale');
    await expect.element(named('Phone')).toHaveValue('020 7946 0001');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a contact couldn’t be added',
      cause: 'The disk is full.',
    });
    // Logged once, with what was thrown.
    expect(logged).toHaveLength(1);

    failing = false;
    await page.getByRole('button', { name: 'Save contact' }).click();
    await expect.element(page.getByText('Ben Hale')).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('logs a contact the store has no application to add to as the application gone', async () => {
    show({ add: () => () => Promise.resolve(undefined) });

    await opener().click();
    await named('Name').fill('Ada Okafor');
    await userEvent.keyboard('{Enter}');
    await expect.element(named('Name')).toHaveValue('Ada Okafor');
    expect(logged).toEqual([
      {
        level: 'error',
        message: 'Applications: a contact couldn’t be added',
        cause: 'The application is gone from the tracker.',
      },
    ]);
  });

  it('says it keeps up to 50 in place of "Add a contact", once it has 50', async () => {
    show({
      contacts: Array.from({ length: 50 }, (_, at) => ({
        id: `c${String(at)}`,
        name: `Person ${String(at + 1)}`,
      })),
    });

    await expect.element(page.getByText('An application keeps up to 50 contacts.')).toBeVisible();
    await expect.element(opener()).not.toBeInTheDocument();
  });

  it('wraps a long name and a long page inside the part', async () => {
    const long = 'Ada Okafor-Lindqvist-Montgomery '.repeat(6).trim();
    show({
      contacts: [
        {
          id: 'ada',
          name: long,
          link: `https://northwind.example/people/${'ada-okafor-'.repeat(20)}profile`,
        },
      ],
    });

    const part = page.getByRole('region', { name: 'Contacts' }).element().getBoundingClientRect();
    for (const shown of [page.getByText(long), page.getByRole('link')]) {
      expect(shown.element().getBoundingClientRect().right).toBeLessThanOrEqual(part.right);
    }
    await expect
      .poll(() => page.getByText(long).element().getBoundingClientRect().height)
      .toBeGreaterThan(30);
  });

  it('names each contact’s menu by their name, with Edit and Delete in it', async () => {
    show({ contacts: [ADA] });

    await expect.element(menu('Ada Okafor')).toHaveAttribute('aria-haspopup', 'true');
    await menu('Ada Okafor').click();
    const items = page.getByRole('menuitem').elements();
    expect(items.map((each) => each.textContent)).toEqual(['Edit', 'Delete']);
  });

  it('edits a contact in its row’s place, kept as written, focus back on its menu', async () => {
    const { replace } = show({ contacts: [ADA, BEN] });

    await pick('Ada Okafor', 'Edit');
    await expect.element(named('Name')).toHaveFocus();
    await expect.element(named('Name')).toHaveValue('Ada Okafor');
    await expect.element(named('Link')).toHaveValue('https://www.linkedin.com/in/ada-okafor/');
    await expect.element(page.getByText('Recruiter', { exact: true })).not.toBeInTheDocument();
    // One form at a time: "Add a contact" stays, for after.
    await expect.element(opener()).toBeVisible();

    await named('Role').fill('Head of talent');
    await named('Phone').fill('');
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText('Head of talent')).toBeVisible();
    expect(replace).toHaveBeenCalledWith('a1', 'contacts', {
      id: 'ada',
      name: 'Ada Okafor',
      role: 'Head of talent',
      email: 'ada@northwind.example',
      link: 'https://www.linkedin.com/in/ada-okafor/',
    });
    await expect.element(menu('Ada Okafor')).toHaveFocus();
    expect(
      page
        .getByRole('listitem')
        .elements()
        .map((each) => each.getAttribute('data-contact')),
    ).toEqual(['ada', 'ben']);
  });

  it('keeps nothing from an edit cancelled, left with Escape, or saved unchanged', async () => {
    const { replace } = show({ contacts: [ADA] });

    await pick('Ada Okafor', 'Edit');
    await named('Name').fill('Ada O.');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(menu('Ada Okafor')).toHaveFocus();

    await pick('Ada Okafor', 'Edit');
    await named('Name').fill('Ada O.');
    await userEvent.keyboard('{Escape}');
    await expect.element(menu('Ada Okafor')).toHaveFocus();

    await pick('Ada Okafor', 'Edit');
    await page.getByRole('button', { name: 'Save contact' }).click();
    await expect.element(menu('Ada Okafor')).toHaveFocus();
    expect(replace).not.toHaveBeenCalled();
  });

  it('opens one form at a time, a form left for another keeping nothing', async () => {
    const { add, replace } = show({ contacts: [ADA, BEN] });

    await pick('Ada Okafor', 'Edit');
    await named('Role').fill('Head of talent');
    await opener().click();
    await expect.element(named('Name')).toHaveFocus();
    await expect.element(named('Name')).toHaveValue('');
    await expect.element(page.getByText('Recruiter', { exact: true })).toBeVisible();

    await named('Name').fill('Chi Eze');
    await pick('Ben Hale', 'Edit');
    await expect.element(named('Name')).toHaveValue('Ben Hale');
    await expect.element(opener()).toBeVisible();
    expect(named('Name').elements()).toHaveLength(1);
    expect(add).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('opens an edit that can’t be kept again with what was written, saying so with its code', async () => {
    show({
      contacts: [ADA],
      replace: () => () => Promise.reject(new Error('The disk is full.')),
    });

    await pick('Ada Okafor', 'Edit');
    await named('Role').fill('Head of talent');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that contact. Try again.');
    await expectReportIt('E161', 'applications');
    await expect.element(named('Role')).toHaveValue('Head of talent');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a contact couldn’t be changed',
      cause: 'The disk is full.',
    });
  });

  it('keeps an edit whose contact is deleted elsewhere, in place of "Add a contact", as a new one', async () => {
    const { add, replace, take } = show({ contacts: [ADA, BEN] });

    await pick('Ada Okafor', 'Edit');
    await named('Role').fill('Head of talent');
    // Deleted in another tab while the form is open.
    await take('a1', 'contacts', 'ada');
    await expect.element(named('Role')).toHaveValue('Head of talent');
    await expect.element(opener()).not.toBeInTheDocument();

    await page.getByRole('button', { name: 'Save contact' }).click();
    await expect.element(page.getByText('Head of talent')).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith('a1', 'contacts', {
      name: 'Ada Okafor',
      role: 'Head of talent',
      email: 'ada@northwind.example',
      phone: '+44 20 7946 0000',
      link: 'https://www.linkedin.com/in/ada-okafor/',
    });
    await expect.element(opener()).toHaveFocus();
  });

  it('opens an edit whose contact went as it was saved in place of "Add a contact", saying why', async () => {
    const { add } = show({
      contacts: [ADA, BEN],
      // Deleted in another tab as the edit was saved.
      replace: (kept, set) => () => {
        set(kept().filter((each) => each.id !== 'ada'));
        return Promise.resolve(false);
      },
    });

    await pick('Ada Okafor', 'Edit');
    await named('Role').fill('Head of talent');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that contact. Try again.');
    await expect.element(named('Role')).toHaveValue('Head of talent');
    expect(logged).toEqual([
      {
        level: 'error',
        message: 'Applications: a contact couldn’t be changed',
        cause: 'The contact is gone from the application, or the application from the tracker.',
      },
    ]);

    await page.getByRole('button', { name: 'Save contact' }).click();
    await expect.element(page.getByText('Head of talent')).toBeVisible();
    expect(add).toHaveBeenCalledWith(
      'a1',
      'contacts',
      expect.objectContaining({ name: 'Ada Okafor', role: 'Head of talent' }),
    );
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('deletes a contact with a toast, focus going to the next one’s menu, and Undo gives it back', async () => {
    const { take, giveBack } = show({ contacts: [ADA, BEN, CHI] });

    await pick('Ben Hale', 'Delete');
    await expect.element(page.getByText('Ben Hale')).not.toBeInTheDocument();
    expect(take).toHaveBeenCalledWith('a1', 'contacts', 'ben');
    await expect.element(page.getByText('Contact deleted.')).toBeVisible();
    await expect.element(menu('Chi Eze')).toHaveFocus();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(menu('Ben Hale')).toHaveFocus();
    expect(giveBack).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
    // By what marks a contact: the toast is in a list of its own, and may still be leaving.
    expect(
      [...document.querySelectorAll('[data-contact]')].map((each) =>
        each.getAttribute('data-contact'),
      ),
    ).toEqual(['ada', 'ben', 'chi']);
  });

  it('sends focus to a menu, never to "Write to them" before it, where writing is offered', async () => {
    const writing: WritingToThem = {
      open: () => Promise.resolve(undefined),
      write: () => Promise.reject(new Error('Not asked here.')),
    };
    show({ contacts: [ADA, BEN, CHI], writing });
    expect(page.getByRole('button', { name: 'Write to them' }).elements()).toHaveLength(2);

    await pick('Ben Hale', 'Delete');
    await expect.element(menu('Chi Eze')).toHaveFocus();

    await pick('Ada Okafor', 'Edit');
    await named('Role').fill('Head of talent');
    await userEvent.keyboard('{Enter}');
    await expect.element(menu('Ada Okafor')).toHaveFocus();
  });

  it('sends focus to the one before where none follows, then to "Add a contact"', async () => {
    show({ contacts: [ADA, BEN] });

    await pick('Ben Hale', 'Delete');
    await expect.element(menu('Ada Okafor')).toHaveFocus();
    await pick('Ada Okafor', 'Delete');
    await expect.element(opener()).toHaveFocus();
    await expect
      .element(page.getByText('No contacts yet. Add the people you hear from, like a recruiter.'))
      .toBeVisible();
  });

  it('says so under the part where a contact can’t be deleted, the contact staying', async () => {
    show({
      contacts: [ADA],
      take: () => () => Promise.reject(new Error('The disk is full.')),
    });

    await pick('Ada Okafor', 'Delete');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t delete that contact. Try again.');
    await expectReportIt('E162', 'applications');
    await expect.element(page.getByText('Ada Okafor')).toBeVisible();
    await expect.element(page.getByText('Contact deleted.')).not.toBeInTheDocument();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a contact couldn’t be deleted',
      cause: 'The disk is full.',
    });
  });

  it('says nothing is back where the application has gone meanwhile', async () => {
    show({ contacts: [ADA, BEN], giveBack: () => () => Promise.resolve(false) });

    await pick('Ben Hale', 'Delete');
    expect(await saidOnceUndone()).toBe('');
    await expect.element(page.getByText('Ben Hale')).not.toBeInTheDocument();
  });

  it('says so in a toast where Undo can’t give a contact back, its Undo trying again', async () => {
    let failing = true;
    show({
      contacts: [ADA],
      giveBack:
        (kept, set) =>
        ({ item }) => {
          if (failing) return Promise.reject(new Error('The disk is full.'));
          set([...kept(), item]);
          return Promise.resolve(true);
        },
    });

    await pick('Ada Okafor', 'Delete');
    await expect.element(opener()).toHaveFocus();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(
        page.getByText('fillfree couldn’t put that contact back. Try again.', { exact: false }),
      )
      .toBeVisible();
    await expect.element(page.getByText('E163', { exact: false })).toBeVisible();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a deleted contact couldn’t be put back',
      cause: 'The disk is full.',
    });

    failing = false;
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(menu('Ada Okafor')).toHaveFocus();
  });
});
