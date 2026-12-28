import { figure } from '../../lib/written-in';

/** "1 job", "39,805 jobs". */
export const jobsCount = (count: number): string =>
  count === 1 ? '1 job' : `${figure(count)} jobs`;

/**
 * How many jobs there are in countries they don't look in: "14 in other countries", or with `more`
 * after the number.
 */
export const elsewhereWords = (count: number, more = ''): string =>
  `${figure(count)}${more} in ${count === 1 ? 'another country' : 'other countries'}`;
