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
import type { ApplicationChanges } from './application-changes';
import { Contacts } from './Contacts';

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

/**
 * Its contacts, kept as the record would keep them and shown again as they change, as the page's
 * reading does; `add` may be given its own way to fail.
 */
function show({
  contacts = [],
  add,
}: {
  contacts?: readonly Contact[];
  add?: (kept: () => Contact[], set: (next: Contact[]) => void) => Add;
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
  const changes = { add: adding } as unknown as Pick<ApplicationChanges, 'add'>;
  function Shown() {
    const now = useSyncExternalStore(subscribe, () => kept);
    return createElement(Contacts, { id: 'a1', contacts: now, changes });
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
      ),
    );
  });
  return { add: adding };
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
});
