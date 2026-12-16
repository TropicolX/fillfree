import { useEffect, useRef, useState } from 'react';
import type { Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import {
  callOf,
  CONTACT_MOST,
  shownAddress,
  type ContactDraft,
  type ContactErrors,
} from './contact-details';
import { Address } from '../../ui/components/Whole';
import { EditMenu } from './EditMenu';
import { WriteToThem } from './WriteToThem';
import type { WritingToThem } from './writing-to-them';
import styles from './application.module.css';

/**
 * A contact: their name, what they do under it, and beside both on its right "Write to them" where
 * there's an email to write to, then its menu; under them, across the row, each way to reach them
 * that's kept, a link each: their email, their phone where it can be called (else its words,
 * named), and their page, in a new tab. "Write to them" opens a note to them under the row in its
 * place, and focus goes back to it as the note closes.
 */
export function ContactRow({
  id,
  contact,
  writing,
  onEdit,
  onDelete,
}: {
  /** The application they're on. */
  id: string;
  contact: Contact;
  /** Writing to them (`writingToThem`); none where the page doesn't offer it. */
  writing?: WritingToThem | undefined;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const call = contact.phone === undefined ? undefined : callOf(contact.phone);
  const [writingOpen, setWritingOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    if (writingOpen || !returning.current) return;
    returning.current = false;
    opener.current?.focus();
  }, [writingOpen]);
  const email = contact.email;
  return (
    <li data-contact={contact.id} className={styles['contact']}>
      <div className={styles['contactText']}>
        <span className={styles['contactName']}>{contact.name}</span>
        {contact.role !== undefined && <span className={styles['day']}>{contact.role}</span>}
        {(contact.email ?? contact.phone ?? contact.link) !== undefined && (
          <span className={styles['reach']}>
            {contact.email !== undefined && (
              <ButtonLink variant="link" href={`mailto:${contact.email}`}>
                <Address>{contact.email}</Address>
              </ButtonLink>
            )}
            {contact.phone !== undefined &&
              (call === undefined ? (
                // Named, as words on their own here would read as what they do.
                <span className={styles['phone']}>Phone: {contact.phone}</span>
              ) : (
                <ButtonLink variant="link" href={call}>
                  {contact.phone}
                </ButtonLink>
              ))}
            {contact.link !== undefined && (
              <ButtonLink variant="link" href={contact.link} target="_blank" rel="noreferrer">
                <Address>{shownAddress(contact.link)}</Address>
              </ButtonLink>
            )}
          </span>
        )}
      </div>
      <div className={styles['contactWays']}>
        {writing !== undefined && email !== undefined && !writingOpen && (
          <Button
            ref={opener}
            variant="link"
            onPress={() => {
              setWritingOpen(true);
            }}
          >
            Write to them
          </Button>
        )}
        <EditMenu named={contact.name} onEdit={onEdit} onDelete={onDelete} />
      </div>
      {writing !== undefined && email !== undefined && writingOpen && (
        <WriteToThem
          id={id}
          contact={{ ...contact, email }}
          writing={writing}
          onClose={() => {
            returning.current = true;
            setWritingOpen(false);
          }}
        />
      )}
    </li>
  );
}

/**
 * A contact's form: their name, the only field asked for, then what they do and each way to reach
 * them. Its name takes focus as it opens; Enter saves, and Escape leaves it as it was.
 */
export function ContactForm({
  draft,
  errors,
  save,
  onChange,
  onSave,
  onCancel,
}: {
  draft: ContactDraft;
  errors: ContactErrors;
  /** What saving it says: "Save contact". */
  save: string;
  onChange: (draft: ContactDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    form.current?.querySelector('input')?.focus();
  }, []);
  // Escape anywhere in it leaves it, from a field or a button alike.
  useEffect(() => {
    const element = form.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel.current();
    };
    element?.addEventListener('keydown', onKey);
    return () => {
      element?.removeEventListener('keydown', onKey);
    };
  }, []);
  const field = (
    name: keyof ContactDraft,
    label: string,
    more: { help?: string; inputMode?: 'email' | 'tel' | 'url' } = {},
  ) => (
    <Field
      label={label}
      value={draft[name]}
      maxLength={CONTACT_MOST[name]}
      autoComplete="off"
      {...more}
      {...(errors[name] === undefined ? {} : { error: errors[name] })}
      onChange={(value) => {
        onChange({ ...draft, [name]: value });
      }}
    />
  );
  return (
    <form
      ref={form}
      className={styles['contactForm']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {field('name', 'Name')}
      {field('role', 'Role', { help: 'Like recruiter or hiring manager.' })}
      {field('email', 'Email', { inputMode: 'email' })}
      {field('phone', 'Phone', { inputMode: 'tel' })}
      <div className={styles['contactWide']}>
        {field('link', 'Link', {
          help: 'Their LinkedIn or another page about them.',
          inputMode: 'url',
        })}
      </div>
      <div className={styles['contactActions']}>
        <Button variant="secondary" type="submit">
          {save}
        </Button>
        <Button variant="link" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
