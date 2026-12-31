import { REGIONS } from '../../bank/standing';
import type { BoardFacts } from '../../job-board/job';
import type { Others } from '../../job-board/job-list';
import type { Said } from '../../job-board/listed';
import type { Pay, Workplace } from '../../jobs/facts';
import { couldSponsor } from '../../jobs/search';
import { range } from '../../lib/text';
import { figure } from '../../lib/written-in';

/*
 * A job's facts as its row and its detail say them: its pay, when it was posted, how it's worked,
 * and what its posting says of a visa and moving.
 */

const DAY = 24 * 60 * 60 * 1000;

/** Each span of time, as pay is said for it. */
const PER: Record<Pay['per'], string> = {
  year: 'a year',
  month: 'a month',
  week: 'a week',
  day: 'a day',
  hour: 'an hour',
};

/**
 * An amount in its currency, the currency plain where a symbol is shared ("SEK", "US$"), so
 * Swedish and Norwegian kronor, or US and Canadian dollars, are never taken for each other.
 */
function amount(value: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'symbol',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** What else a row's job is: "11 more places", or where they're all in its own, "3 openings". */
export function othersWords({ count, places }: Others): string {
  if (places === 0) return `${figure(count + 1)} openings`;
  return `${figure(places)} more ${places === 1 ? 'place' : 'places'}`;
}

/** The same with the row's own place among them, for where there's no room to say it: "12 places". */
export function placesWords({ places }: Others, own: string): string {
  return `${figure(places + own.split('; ').length)} places`;
}

/** What a job pays: "SEK 42,000 to SEK 48,000 a month", "From US$120,000 a year". */
export function payWords({ currency, min, max, per }: Pay): string {
  const span = PER[per];
  if (min !== undefined && max !== undefined && min !== max) {
    return `${range(amount(min, currency), amount(max, currency))} ${span}`;
  }
  if (min !== undefined && max === undefined) return `From ${amount(min, currency)} ${span}`;
  if (min === undefined && max !== undefined) return `Up to ${amount(max, currency)} ${span}`;
  return `${amount(min ?? max ?? 0, currency)} ${span}`;
}

/**
 * Amounts short, as a row says them: thousands and millions as K and M ("NOK 620K"); under a
 * thousand, as money is written ("CA$52.50", "US$30"), not "CA$52.5".
 */
const short = (currency: string, largest: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'symbol',
    ...(largest < 1_000
      ? { trailingZeroDisplay: 'stripIfInteger' }
      : { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1 }),
  });

/**
 * What a job pays, short, for its row (DESIGN 7, "Pay and when it was posted"): "NOK 620–710K a
 * year", "From £38K a year", "Up to US$30 an hour". The pane says it in full (`payWords`).
 */
export function payShort({ currency, min, max, per }: Pay): string {
  const span = PER[per];
  const amounts = short(currency, Math.max(min ?? 0, max ?? 0));
  if (min !== undefined && max !== undefined && min !== max) {
    return `${amounts.formatRange(min, max)} ${span}`;
  }
  if (min !== undefined && max === undefined) return `From ${amounts.format(min)} ${span}`;
  if (min === undefined && max !== undefined) return `Up to ${amounts.format(max)} ${span}`;
  return `${amounts.format(min ?? max ?? 0)} ${span}`;
}

/** "1 week", "3 weeks". */
const counted = (count: number, unit: string) =>
  `${String(count)} ${unit}${count === 1 ? '' : 's'}`;

/** When a job was posted, counted back from `now`: "Posted 3 days ago". */
export function postedWords(postedAt: number, now: number): string {
  const days = Math.floor((now - postedAt) / DAY);
  if (days < 1) return 'Posted today';
  if (days === 1) return 'Posted yesterday';
  if (days < 7) return `Posted ${counted(days, 'day')} ago`;
  if (days < 30) return `Posted ${counted(Math.floor(days / 7), 'week')} ago`;
  if (days < 365) return `Posted ${counted(Math.floor(days / 30), 'month')} ago`;
  return 'Posted over a year ago';
}

/** How a job is worked, in the words of the search's "Way of working". */
export const workplaceWords = (workplace: Workplace): string =>
  ({ remote: 'Remote', hybrid: 'Hybrid', onsite: 'On site' })[workplace];

/**
 * What its posting says of a visa and moving: "Sponsors a visa, helps with moving"; that it doesn't
 * sponsor one, unless that's left out.
 */
export function movingWords(said: BoardFacts | undefined, saysNo = true): string {
  const moving = said?.relocation === true;
  if (said?.visa === undefined || (said.visa === 'no' && !saysNo)) {
    return moving ? 'Helps with moving' : '';
  }
  const visa = said.visa === 'yes' ? 'Sponsors a visa' : 'Doesn’t sponsor a visa';
  return moving ? `${visa}, helps with moving` : visa;
}

/**
 * Whether someone would need a visa for a job, as none of its countries is one of `theirs` to work
 * in, or in a region of theirs. Nothing where its countries or theirs aren't known.
 */
export function needsVisa(said: Said | undefined, theirs: readonly string[]): boolean | undefined {
  const countries = said?.countries ?? [];
  if (theirs.length === 0 || countries.length === 0) return undefined;
  const canWorkIn = (country: string) =>
    theirs.some((id) => id === country || REGIONS[id]?.members.includes(country) === true);
  return !countries.some(canWorkIn);
}

/**
 * The same, as its row says it: that it doesn't sponsor one, or that it could, is only for someone
 * who'd need it.
 */
export function movingOnRow(said: Said | undefined, theirs: readonly string[]): string {
  const needs = needsVisa(said, theirs) === true;
  const words = movingWords(said, needs);
  if (!needs || !couldSponsor(said)) return words;
  return words === '' ? 'Could sponsor a visa' : `${words}, could sponsor a visa`;
}
