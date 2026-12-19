/** British English, for a browser that lists no English among its languages. */
const BRITISH = 'en-GB';

/**
 * The language fillfree writes its days, times and counts in. Its words are English, so these are
 * too: in the browser's own English where it lists one ("en-US", "en-GB", "en-IN"), else in
 * British English, as the pay is. A German day or count among English words ("From 3. März
 * 2031", "2.000 jobs") reads as a fault. What fillfree reads of the person's own keeps the
 * browser's language: a sheet's dates, and the day their week starts.
 */
export function writtenIn(): string {
  const languages = [...navigator.languages, navigator.language];
  return languages.find((tag) => /^en(?:-|$)/iu.test(tag)) ?? BRITISH;
}

/** A count as fillfree writes it, in `writtenIn`'s English: "2,000", never "2.000". */
export const figure = (count: number): string => count.toLocaleString(writtenIn());
