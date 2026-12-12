import { useContext, useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_CONTACTS, type Contact } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import type { ApplicationChanges } from './application-changes';
import { ContactForm, ContactRow } from './ContactRow';
import { contactOf, NO_CONTACT, type ContactDraft, type ContactErrors } from './contact-details';
import styles from './application.module.css';

/*
 * The people on an application, on its page: each a row with their name, what they do, and the
 * ways to reach them; under them "Add a contact", opening a form in its place. A contact is kept as
 * it's saved, the form closing at once; one that can't be kept opens the form again with what was
 * written, and says so under the part, with its code. Focus goes back to "Add a contact" as the
 * form closes, and to the first field that's wrong where it can't be saved as it is.
 */

export function Contacts({
  id,
  contacts,
  changes,
}: {
  id: string;
  contacts: readonly Contact[];
  changes: Pick<ApplicationChanges, 'add'>;
}) {
  const shown = useContext(ShownAt);
  /** The contact being added, as it's written, and what's wrong with it. */
  const [adding, setAdding] = useState<{ draft: ContactDraft; errors: ContactErrors }>();
  const [failed, setFailed] = useState(false);
  const part = useRef<HTMLDivElement>(null);
  /** Where focus goes once the page shows the change: back to the button, or to what's wrong. */
  const follow = useRef<'opener' | 'wrong' | undefined>(undefined);

  useEffect(() => {
    const want = follow.current;
    if (want === undefined) return;
    follow.current = undefined;
    part.current
      ?.querySelector<HTMLElement>(want === 'opener' ? '[data-opens]' : '[aria-invalid="true"]')
      ?.focus();
  });

  const close = () => {
    follow.current = 'opener';
    setAdding(undefined);
  };

  const save = (draft: ContactDraft) => {
    const checked = contactOf(draft);
    if ('errors' in checked) {
      follow.current = 'wrong';
      setAdding({ draft, errors: checked.errors });
      return;
    }
    close();
    void (async () => {
      let cause: unknown;
      try {
        const added = await changes.add(id, 'contacts', checked.contact);
        if (added !== undefined) {
          setFailed(false);
          return;
        }
        cause = new Error('The application is gone from the tracker, or holds 50 already.');
      } catch (error) {
        cause = error;
      }
      // Logged once, with why: what was thrown, or that there's nowhere to keep it.
      logger.error('Applications: a contact couldn’t be added', cause);
      setFailed(true);
      // Opened again with what was written, unless it's open for another.
      setAdding((open) => open ?? { draft, errors: {} });
    })();
  };

  return (
    <div ref={part} className={styles['contacts']}>
      {contacts.length === 0 ? (
        <p className={styles['none']}>
          No contacts yet. Add the people you hear from, like a recruiter.
        </p>
      ) : (
        <ul className={styles['contactList']}>
          {contacts.map((contact) => (
            <ContactRow key={contact.id} contact={contact} />
          ))}
        </ul>
      )}
      {adding !== undefined ? (
        <ContactForm
          draft={adding.draft}
          errors={adding.errors}
          save="Save contact"
          onChange={(draft) => {
            setAdding({ draft, errors: adding.errors });
          }}
          onSave={() => {
            save(adding.draft);
          }}
          onCancel={close}
        />
      ) : contacts.length >= MOST_CONTACTS ? (
        <p className={styles['none']}>An application keeps up to 50 contacts.</p>
      ) : (
        <div className={styles['opens']}>
          <Button
            variant="secondary"
            data-opens
            onPress={() => {
              setAdding({ draft: NO_CONTACT, errors: {} });
            }}
          >
            Add a contact
          </Button>
        </div>
      )}
      {failed && <Failure error={ERRORS.contactUnsaved} className={styles['problem']} {...shown} />}
    </div>
  );
}
