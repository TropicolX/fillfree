import { writtenIn } from '../../lib/written-in';

/*
 * The empty Jobs page's words (DESIGN 7, "An empty page shows what comes"): what the feed reads,
 * counted from the person's own employers, as Settings' "Job feed" lists them.
 */

/**
 * Where the feed's jobs come from: the employers' own boards, then the two every feed reads.
 * `employers` is how many are in the feed, `undefined` where they can't be read.
 */
export function feedFromWords(employers: number | undefined, locale = writtenIn()): string {
  if (employers === undefined) {
    return 'From the employers’ job boards in your feed, Hacker News and Remote OK.';
  }
  if (employers === 0) return 'From Hacker News and Remote OK.';
  if (employers === 1) return 'From 1 employer’s job board, Hacker News and Remote OK.';
  const many = employers.toLocaleString(locale);
  return `From ${many} employers’ job boards, Hacker News and Remote OK.`;
}
