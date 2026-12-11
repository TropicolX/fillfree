import type { Profile } from '../profiles/profile';

/*
 * A profile's parts as a resume shows them, whatever the template: its dates, its addresses, its
 * place and its contact line. Headings and dates are in English for now.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A profile's date as a resume shows it: "Sep 2023", or "2023" for a year alone; none, "". */
export function dateOf(date: string | null): string {
  if (date === null) return '';
  const [year = '', month] = date.split('-');
  const name = month === undefined ? undefined : MONTHS[Number(month) - 1];
  return name === undefined ? year : `${name} ${year}`;
}

/**
 * When something ran: "Apr 2019 – Feb 2024", "Sep 2023 – Present" while it still is, or one date
 * where there's only one, or it began and ended in the same month.
 */
export function datesOf(when: {
  readonly start: string | null;
  readonly end: string | null;
  readonly current?: boolean;
}): string {
  const from = dateOf(when.start);
  const to = when.current === true ? (from === '' ? '' : 'Present') : dateOf(when.end);
  if (from === '' || to === '' || from === to) return from || to;
  return `${from} \u2013 ${to}`;
}

/** A scheme at an address's start: one followed by "//", or an email's or a phone's. */
const SCHEME = /^(?:[a-z][a-z\d+.-]*:\/\/|mailto:|tel:)/i;

/** A link's address to open: as given with its scheme, or on the web without one. */
export const webAddress = (address: string): string =>
  SCHEME.test(address.trim()) ? address.trim() : `https://${address.trim()}`;

/** An address as a resume shows it: without "https://" or "www.", nor a slash at its end. */
export const shownAddress = (address: string): string =>
  address
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');

/** A phone number to call from the page: its digits and a leading "+"; none with too few. */
export function phoneAddress(phone: string): string | undefined {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 3) return undefined;
  return `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits}`;
}

/** Where a profile is: its town and its country, or its region where there's no town. */
export function placeOf({ city, region, country }: Profile['contact']['location']): string {
  return [city || region, country].filter((part) => part !== '').join(', ');
}

/** A piece of the contact line: its text, and the address it opens, if any. */
export interface ContactPiece {
  readonly text: string;
  readonly link?: string;
}

/** The contact line's pieces, in order: the email, the phone, the place, then each link. */
export function contactOf({ contact, links }: Profile): ContactPiece[] {
  const pieces: ContactPiece[] = [];
  if (contact.email !== '') pieces.push({ text: contact.email, link: `mailto:${contact.email}` });
  if (contact.phone !== '') {
    const link = phoneAddress(contact.phone);
    pieces.push(link === undefined ? { text: contact.phone } : { text: contact.phone, link });
  }
  const place = placeOf(contact.location);
  if (place !== '') pieces.push({ text: place });
  for (const { url } of links) pieces.push({ text: shownAddress(url), link: webAddress(url) });
  return pieces;
}
