import { writtenIn } from '../lib/written-in';

/**
 * A time as the person's own clock shows it: "2:04 PM", or "14:04" where theirs runs to 24 hours.
 * Every time fillfree writes for the person comes from here, so a log, a notice and a row never
 * disagree on how a time looks. `locale` is for tests; the person's own is the browser's English
 * on the browser's own clock (`writtenIn`).
 */
export const clockTime = (at: Date | number, locale = writtenIn()): string =>
  new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(at);
