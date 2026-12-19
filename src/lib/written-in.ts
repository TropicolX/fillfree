/** British English, for a browser that lists no English among its languages. */
const BRITISH = 'en-GB';

/**
 * The language fillfree writes its days, times and counts in. Its words are English, so these are
 * too: in the browser's own English where it lists one ("en-US", "en-GB", "en-IN"), else in
 * British English, as the pay is. A German day or count among English words ("From 3. März
 * 2031", "2.000 jobs") reads as a fault. A time keeps the person's own clock, the 12 or 24 hours
 * of the browser's language: a German browser that also lists en-US writes "14:04", not
 * "2:04 PM". What fillfree reads of the person's own keeps the browser's language: a sheet's
 * dates, and the day their week starts.
 */
export function writtenIn(): string {
  const languages = [...navigator.languages, navigator.language];
  const english = languages.find((tag) => /^en(?:-|$)/iu.test(tag)) ?? BRITISH;
  const hourCycle = clockOf(navigator.language);
  return hourCycle === undefined ? english : new Intl.Locale(english, { hourCycle }).toString();
}

/** The 12- or 24-hour clock a language keeps; none for one Intl can't read. */
function clockOf(language: string): Intl.LocaleHourCycleKey | undefined {
  try {
    return new Intl.DateTimeFormat(language, { hour: 'numeric' }).resolvedOptions().hourCycle;
  } catch {
    return undefined;
  }
}

/** A count as fillfree writes it, in `writtenIn`'s English: "2,000", never "2.000". */
export const figure = (count: number): string => count.toLocaleString(writtenIn());
