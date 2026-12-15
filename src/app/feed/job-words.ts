import type { Pay, Workplace } from '../../jobs/facts';
import { range } from '../../lib/text';

/*
 * A job's facts as its detail says them: its pay, when it was posted and how it's worked.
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
