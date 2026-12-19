import { figure, writtenIn } from '../../lib/written-in';

/*
 * The words of "what you told them" on the panel (DESIGN 6): the line, and the heading over each
 * application sent. Days in the person's own time and in their browser's English, as the
 * dashboard says them, held together by no-break spaces, so a line never ends inside one.
 */

/** "3 December", or "3 December 2025" from another year; "December 3" in American English. */
export const sentDay = (at: number, now: Date, locale = writtenIn()): string =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(new Date(at).getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
    .format(at)
    .replace(/\s/g, ' ');

/** One sent: when, and the profile it went with where its record kept one. */
interface Went {
  sentAt: number;
  profile?: { id: string; name: string };
}

const NAMES = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** "once", "twice", "3 times". */
const times = (count: number) =>
  count === 1 ? 'once' : count === 2 ? 'twice' : `${figure(count)} times`;

/**
 * The profile one went with, by its name then, where that isn't the one this form fills from;
 * nothing where either isn't known.
 */
const otherProfile = ({ profile }: Went, profileId: string | undefined) =>
  profileId === undefined || profile === undefined || profile.id === profileId
    ? undefined
    : profile;

/**
 * ", with your Pilotage roles profile" where every one went with others, ", once with your
 * Pilotage roles profile" where some went with this one; nothing where none went with another.
 */
function withOthers(sent: readonly Went[], profileId: string | undefined): string {
  const others = sent.flatMap((each) => otherProfile(each, profileId) ?? []);
  // One name a profile, by its id, the latest it went under (`sent` is the latest first): one
  // renamed between two is still one.
  const named = new Map<string, string>();
  for (const { id, name } of others) if (!named.has(id)) named.set(id, name);
  const names = [...named.values()];
  const [only] = names;
  if (only === undefined) return '';
  if (others.length < sent.length) {
    return names.length === 1
      ? `, ${times(others.length)} with your ${only} profile`
      : `, ${times(others.length)} with other profiles`;
  }
  return `, with your ${NAMES.format(names)} profile${names.length === 1 ? '' : 's'}`;
}

/**
 * "You applied to Harbour Ferries on 3 December.", or "You applied to Harbour Ferries twice
 * before.", "… 3 times before.", saying which profiles they went with where that wasn't this
 * form's (`profileId`).
 */
export function toldLine(
  company: string,
  sent: readonly Went[],
  now: Date,
  profileId?: string,
  locale = writtenIn(),
): string {
  const [only] = sent;
  const said =
    sent.length === 1 && only !== undefined
      ? `You applied to ${company} on ${sentDay(only.sentAt, now, locale)}`
      : `You applied to ${company} ${times(sent.length)} before`;
  return `${said}${withOthers(sent, profileId)}.`;
}

/** "Fleet Planner, 3 December", with ", with your Pilotage roles profile" for another's. */
export function toldHeading(
  sent: Went & { title: string },
  now: Date,
  profileId?: string,
  locale = writtenIn(),
) {
  const other = otherProfile(sent, profileId)?.name;
  const heading = `${sent.title}, ${sentDay(sent.sentAt, now, locale)}`;
  return other === undefined ? heading : `${heading}, with your ${other} profile`;
}
