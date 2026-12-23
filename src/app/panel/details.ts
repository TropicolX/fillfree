import type { Topic } from '../../engine/classify';
import type { Proposed } from './proposed';

/*
 * "What goes in" once they've had fillfree fill a form (DESIGN 7, "What goes in, folded once
 * they've filled a form"): what it takes from their profile's contact details, as one row.
 */

/** A contact detail by its name in "Your details". */
const DETAILS: Partial<Record<Topic, string>> = {
  'first-name': 'first name',
  'last-name': 'last name',
  'full-name': 'full name',
  email: 'email',
  phone: 'phone',
  'phone-code': 'phone code',
  location: 'location',
  city: 'city',
  region: 'region',
  country: 'country',
  'postal-code': 'postal code',
  address: 'address',
  linkedin: 'LinkedIn',
  github: 'GitHub',
  portfolio: 'portfolio',
  website: 'website',
};

const LISTED = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** The rows "Your details" stands for, and the line that names them. */
export interface Details {
  /** Their IDs. */
  ids: ReadonlySet<string>;
  /** The first of them, whose place "Your details" takes. */
  at: string;
  /**
   * Each detail named once, in the form's order: "First name, email and phone". The line over
   * them says they're from the profile.
   */
  line: string;
}

/**
 * The rows that fold into "Your details": each a contact detail from their profile that fillfree
 * is sure of. One shown for review keeps its row, as do a file, a kept answer and a saved one.
 * None where there's only one, as a row for one detail saves nothing.
 */
export function detailsIn(rows: readonly Proposed[]): Details | undefined {
  const details = rows.flatMap(({ id, from, sure, topic }) => {
    const named = topic === undefined ? undefined : DETAILS[topic];
    return from === 'profile' && sure && named !== undefined ? [{ id, named }] : [];
  });
  const [first] = details;
  if (first === undefined || details.length < 2) return undefined;
  const listed = LISTED.format(new Set(details.map(({ named }) => named)));
  return {
    ids: new Set(details.map(({ id }) => id)),
    at: first.id,
    line: `${listed.charAt(0).toUpperCase()}${listed.slice(1)}`,
  };
}
