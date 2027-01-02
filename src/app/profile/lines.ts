import { range } from '../../lib/text';
import { dateOf } from './fix-profile';

/** When a role or degree ran: "2019 to 2021", "2021 to now", or nothing when no date was read. */
export function whenOf(start: string | null, end: string | null, current = false): string {
  const to = current ? 'now' : end === null ? '' : dateOf(end);
  if (start === null) return to;
  return to === '' ? dateOf(start) : range(dateOf(start), to);
}

/** The words that hold something, joined: "Product Designer, Tessel". */
export const joined = (words: readonly string[], by: string) =>
  words.filter((word) => word !== '').join(by);
