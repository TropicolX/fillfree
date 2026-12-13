import { Contact } from '../../tracker/record';
import { isEmailAddress, NOT_A_WEB_ADDRESS, NOT_AN_EMAIL, webAddressOf } from '../addresses';

/* The people on an application, as its page writes and shows them. */

/** What's written in a contact's form, each field as typed. */
export interface ContactDraft {
  name: string;
  role: string;
  email: string;
  phone: string;
  link: string;
}

export const NO_CONTACT: ContactDraft = { name: '', role: '', email: '', phone: '', link: '' };

/** The most each of a contact's fields holds, as the record keeps them. */
export const CONTACT_MOST: Readonly<Record<keyof ContactDraft, number>> = {
  name: 200,
  role: 200,
  email: 320,
  phone: 50,
  link: 2000,
};

/** A contact as its form shows it to be changed. */
export const draftOf = (contact: Contact): ContactDraft => ({
  name: contact.name,
  role: contact.role ?? '',
  email: contact.email ?? '',
  phone: contact.phone ?? '',
  link: contact.link ?? '',
});

/** What's wrong with a contact's form, by field, in the person's words. */
export type ContactErrors = Partial<Record<keyof ContactDraft, string>>;

/**
 * A contact as it's kept from what's written: trimmed, with what's left empty left out, and a link
 * written without "https://" given it. Else what's wrong, by field: no name, or an email or a link
 * that isn't one, checked as the record checks them, so one that passes is always kept.
 */
export function contactOf(
  draft: ContactDraft,
): { contact: Omit<Contact, 'id'> } | { errors: ContactErrors } {
  const [name, role, email, phone, written] = [
    draft.name,
    draft.role,
    draft.email,
    draft.phone,
    draft.link,
  ].map((each) => each.trim()) as [string, string, string, string, string];
  const link = written === '' ? undefined : webAddressOf(written);
  const errors: ContactErrors = {};
  if (name === '') errors.name = 'Write their name.';
  if (email !== '' && !(isEmailAddress(email) && Contact.shape.email.safeParse(email).success)) {
    errors.email = NOT_AN_EMAIL;
  }
  if (written !== '' && (link === undefined || !Contact.shape.link.safeParse(link).success)) {
    errors.link = NOT_A_WEB_ADDRESS;
  }
  if (Object.keys(errors).length > 0) return { errors };
  return {
    contact: {
      name,
      ...(role === '' ? {} : { role }),
      ...(email === '' ? {} : { email }),
      ...(phone === '' ? {} : { phone }),
      ...(link === undefined ? {} : { link }),
    },
  };
}

/**
 * A page's address as it's shown: its site and path, "linkedin.com/in/ada-okafor", without its
 * scheme, "www." or a closing slash, and its path's letters as written rather than escaped. Its
 * query goes, but for an `id` alone, which some sites name someone's page by
 * ("news.ycombinator.com/user?id=ama").
 */
export function shownAddress(link: string): string {
  const { hostname, pathname, searchParams } = new URL(link);
  const id = searchParams.get('id');
  const named = id !== null && [...searchParams.keys()].length === 1 ? `?id=${id}` : '';
  let path = pathname === '/' ? '' : pathname.replace(/\/$/u, '');
  try {
    path = decodeURI(path);
  } catch {
    // Escaped as it can't be read otherwise: shown as it is.
  }
  return `${hostname.replace(/^www\./u, '')}${path}${named}`;
}

/**
 * What a phone's link calls: its digits, and a plus where it starts with one. None where it has no
 * digits, as a number written in words can't be called.
 */
export function callOf(phone: string): string | undefined {
  const digits = phone.replace(/\D/gu, '');
  if (digits === '') return undefined;
  return `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits}`;
}
