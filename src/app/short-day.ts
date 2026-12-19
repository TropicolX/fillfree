import { asOne } from '../lib/text';
import { writtenIn } from '../lib/written-in';

/**
 * A day as a list says it: "4 Dec", with the year where it isn't this one ("4 Dec 2025"), said as
 * one, so a line never ends inside it.
 */
export function shortDay(at: number, now: number, locale = writtenIn()): string {
  const then = new Date(at);
  const thisYear = then.getFullYear() === new Date(now).getFullYear();
  return asOne(
    then.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      ...(thisYear ? {} : { year: 'numeric' }),
    }),
  );
}
