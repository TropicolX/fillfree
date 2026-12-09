/*
 * The words of "what you told them" on the panel (DESIGN 6): the line, and the heading over each
 * application sent. Days in the person's own time, held together by no-break spaces, so a line
 * never ends inside one.
 */

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const DAY_AND_YEAR = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** "3 December", or "3 December 2025" from another year. */
export const sentDay = (at: number, now: Date): string =>
  (new Date(at).getFullYear() === now.getFullYear() ? DAY : DAY_AND_YEAR)
    .format(at)
    .replace(/\s/g, ' ');

/**
 * "You applied to Harbour Ferries on 3 December.", or "You applied to Harbour Ferries twice
 * before.", "… 3 times before."
 */
export function toldLine(company: string, sent: readonly { sentAt: number }[], now: Date): string {
  const [only] = sent;
  if (sent.length === 1 && only !== undefined) {
    return `You applied to ${company} on ${sentDay(only.sentAt, now)}.`;
  }
  const times = sent.length === 2 ? 'twice' : `${sent.length.toLocaleString()} times`;
  return `You applied to ${company} ${times} before.`;
}

/** "Fleet Planner, 3 December". */
export const toldHeading = ({ title, sentAt }: { title: string; sentAt: number }, now: Date) =>
  `${title}, ${sentDay(sentAt, now)}`;
