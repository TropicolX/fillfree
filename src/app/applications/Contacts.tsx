import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { ERRORS, withCode, type ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_CONTACTS, type Contact } from '../../tracker/record';
import type { Taken } from '../../tracker/records-repository';
import { Button } from '../../ui/components/Button';
import { showToast } from '../../ui/components/Toast';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import type { ApplicationChanges } from './application-changes';
import type { WritingToThem } from './writing-to-them';
import { ContactForm, ContactRow } from './ContactRow';
import {
  contactOf,
  draftOf,
  NO_CONTACT,
  type ContactDraft,
  type ContactErrors,
} from './contact-details';
import styles from './application.module.css';

/*
 * The people on an application, on its page: each a row with their name, what they do, the ways
 * to reach them, and a menu to edit or delete them; under them "Add a contact", opening a form in
 * its place. One form is open at a time: adding one, or editing one in its row's place. A change
 * is kept as it's saved, the form closing at once; one that can't be kept opens the form again
 * with what was written, and says so under the part, with its code. A deleted one goes with a
 * toast whose "Undo" gives it back where it stood. An edit whose contact goes, as in another tab,
 * shows in place of "Add a contact", and is saved as a new one. Focus follows a contact to its
 * menu where it shows; where it doesn't, it goes to the menu of the contact that took its place,
 * else "Add a contact"; and to the first field that's wrong where a form can't be saved as it is.
 */

/** The form that's open: adding one, or editing the one with `id`. */
interface Open {
  id?: string | undefined;
  draft: ContactDraft;
  errors: ContactErrors;
}

/** A contact's change, for focus to follow once the page shows it; or a form that's wrong. */
type Follow =
  | 'wrong'
  | {
      /** The contact whose menu takes focus, or none for "Add a contact". */
      id?: string | undefined;
      /** Whether the contacts shown have the change yet. */
      shows: (contacts: readonly Contact[]) => boolean;
      /** The contact that took its place, where it no longer shows. */
      instead?: string | undefined;
    };

const has = (contacts: readonly Contact[], id: string) => contacts.some((each) => each.id === id);

/** Whether a contact is kept as written: nothing to save. */
const same = (contact: Contact, written: Omit<Contact, 'id'>) =>
  (['name', 'role', 'email', 'phone', 'link'] as const).every(
    (field) => contact[field] === written[field],
  );

export function Contacts({
  id,
  contacts,
  changes,
  writing,
}: {
  id: string;
  contacts: readonly Contact[];
  changes: Pick<ApplicationChanges, 'add' | 'replace' | 'take' | 'giveBack'>;
  /** Writing to someone on it, from their row (`writingToThem`). */
  writing?: WritingToThem | undefined;
}) {
  const shown = useContext(ShownAt);
  const [open, setOpen] = useState<Open>();
  /** What couldn't be kept, said under the part: a contact saved, or deleted. */
  const [failed, setFailed] = useState<ErrorEntry>();
  const part = useRef<HTMLDivElement>(null);
  const follow = useRef<Follow | undefined>(undefined);

  const menuOf = (contact: string | undefined) =>
    contact === undefined
      ? undefined
      : part.current?.querySelector<HTMLElement>(
          `[data-contact="${CSS.escape(contact)}"] [data-more]`,
        );

  useLayoutEffect(() => {
    const want = follow.current;
    if (want === undefined) return;
    if (want === 'wrong') {
      follow.current = undefined;
      part.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!want.shows(contacts)) return;
    follow.current = undefined;
    focusOnceReachable(
      menuOf(want.id) ??
        menuOf(want.instead) ??
        part.current?.querySelector<HTMLElement>('[data-opens]'),
    );
  });

  /** Closes the form, focus going back to where it was opened from. */
  const close = (contact?: string) => {
    follow.current = { id: contact, shows: () => true };
    setOpen(undefined);
  };

  /** Logs why a change wasn't kept, says so under the part, and opens its form again. */
  const unkept = (form: Open, adding: boolean, cause: unknown) => {
    if (adding) logger.error('Applications: a contact couldn’t be added', cause);
    else logger.error('Applications: a contact couldn’t be changed', cause);
    follow.current = undefined;
    setFailed(ERRORS.contactUnsaved);
    // Opened again with what was written, unless another form is open.
    setOpen((now) => now ?? { ...form, errors: {} });
  };

  const save = (form: Open) => {
    const checked = contactOf(form.draft);
    if ('errors' in checked) {
      follow.current = 'wrong';
      setOpen({ ...form, errors: checked.errors });
      return;
    }
    const was = form.id === undefined ? undefined : contacts.find((each) => each.id === form.id);
    // An edit whose contact is gone is kept as a new one.
    if (was !== undefined && same(was, checked.contact)) {
      close(was.id);
      return;
    }
    follow.current =
      was === undefined
        ? { shows: () => true }
        : {
            id: was.id,
            shows: (list) => {
              const changed = list.find((each) => each.id === was.id);
              return changed === undefined || same(changed, checked.contact);
            },
          };
    setOpen(undefined);
    void (async () => {
      let kept: unknown;
      try {
        kept =
          was === undefined
            ? await changes.add(id, 'contacts', checked.contact)
            : await changes.replace(id, 'contacts', { id: was.id, ...checked.contact });
      } catch (error) {
        unkept(form, was === undefined, error);
        return;
      }
      if (kept === undefined || kept === false) {
        unkept(
          form,
          was === undefined,
          new Error(
            was === undefined
              ? 'The application is gone from the tracker.'
              : 'The contact is gone from the application, or the application from the tracker.',
          ),
        );
        return;
      }
      setFailed(undefined);
    })();
  };

  const remove = async (contact: Contact) => {
    const place = contacts.indexOf(contact);
    follow.current = {
      id: contact.id,
      shows: (list) => !has(list, contact.id),
      instead: (contacts[place + 1] ?? contacts[place - 1])?.id,
    };
    let taken: Taken<'contacts'> | undefined;
    try {
      taken = await changes.take(id, 'contacts', contact.id);
    } catch (error) {
      logger.error('Applications: a contact couldn’t be deleted', error);
      follow.current = undefined;
      setFailed(ERRORS.contactUndeleted);
      return;
    }
    setFailed(undefined);
    // Gone already, as from another tab: the page reads it gone, with nothing to give back.
    if (taken === undefined) return;
    const back = taken;
    const undo = async () => {
      follow.current = { id: contact.id, shows: (list) => has(list, contact.id) };
      try {
        // False where the application is gone, as the page then reads, or has it again.
        if (!(await changes.giveBack(back))) return false;
      } catch (error) {
        logger.error('Applications: a deleted contact couldn’t be put back', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.contactUnreturned), undo, back: 'They’re back.' });
      }
    };
    showToast({ text: 'Contact deleted.', undo, back: 'They’re back.' });
  };

  // One form is open at a time, adding one or in a row's place while that contact is listed.
  const inRow = open?.id !== undefined && has(contacts, open.id);
  const form = open && (
    <ContactForm
      draft={open.draft}
      errors={open.errors}
      save="Save contact"
      onChange={(draft) => {
        setOpen({ ...open, draft });
      }}
      onSave={() => {
        save(open);
      }}
      onCancel={() => {
        close(open.id);
      }}
    />
  );

  return (
    <div ref={part} className={styles['contacts']}>
      {contacts.length === 0 ? (
        <p className={styles['none']}>
          No contacts yet. Add the people you hear from, like a recruiter.
        </p>
      ) : (
        <ul className={styles['contactList']}>
          {contacts.map((contact) =>
            open?.id === contact.id ? (
              <li key={contact.id} data-contact={contact.id} className={styles['editing']}>
                {form}
              </li>
            ) : (
              <ContactRow
                key={contact.id}
                id={id}
                contact={contact}
                writing={writing}
                onEdit={() => {
                  setOpen({ id: contact.id, draft: draftOf(contact), errors: {} });
                }}
                onDelete={() => void remove(contact)}
              />
            ),
          )}
        </ul>
      )}
      {open !== undefined && !inRow ? (
        form
      ) : contacts.length >= MOST_CONTACTS ? (
        <p className={styles['none']}>An application keeps up to 50 contacts.</p>
      ) : (
        <div className={styles['opens']}>
          <Button
            variant="secondary"
            data-opens
            onPress={() => {
              setOpen({ draft: NO_CONTACT, errors: {} });
            }}
          >
            Add a contact
          </Button>
        </div>
      )}
      {failed !== undefined && <Failure error={failed} className={styles['problem']} {...shown} />}
    </div>
  );
}
