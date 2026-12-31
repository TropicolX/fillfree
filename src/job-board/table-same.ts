import { companyAsked } from '../jobs/company-asked';
import { sameTitle } from '../jobs/same-title';

/*
 * Which of a table's jobs are one job in many places (DESIGN 7, "One row for a job in many places"):
 * a company's with the same title. There can be millions, so they're told by numbers: comparing
 * their titles one with another takes many times longer.
 */

/**
 * A number for each title: the same one where two are the same (`sameTitle`), and else the same by
 * chance once in some billions (FNV-1a). Reading it from all of a big table's takes a while, so it's
 * kept with the table: another way to count is another form (`FORM`).
 */
export const titleNumbers = (titles: readonly string[]) =>
  Uint32Array.from(titles, (title) => {
    const said = sameTitle(title);
    let number = 0x811c9dc5;
    for (let at = 0; at < said.length; at += 1) {
      number = Math.imul(number ^ said.charCodeAt(at), 0x01000193);
    }
    return number;
  });

/** Which jobs are one: a number for each by its place, the same for those that are. */
export interface OneJob {
  of: Uint32Array;
  /** How many there are of those numbers, which go up from 0. */
  count: number;
}

/** What's known of a table's jobs: whose each is, and its title's number. */
export interface TitlesOf {
  employer: ArrayLike<number>;
  /** Each employer's company, as it's asked for (`companyAsked`). */
  companies: readonly string[];
  titles: ArrayLike<number>;
}

/** How full the table below gets at most, so that few of its jobs have to look past their own row. */
const FULL = 2 / 3;

/** Which of a table's jobs are one. One whose employer has no name is always by itself. */
export function oneJobIn({ employer, companies, titles }: TitlesOf): OneJob {
  const { length } = titles;
  const ids = new Map<string, number>();
  const companyOf = Uint32Array.from(companies, (company) => {
    if (company === '') return 0;
    const id = ids.get(company) ?? ids.size + 1;
    ids.set(company, id);
    return id;
  });
  const isOne = (at: number, other: number) =>
    titles[at] === titles[other] &&
    companyOf[employer[at] ?? 0] === companyOf[employer[other] ?? 0];
  const of = new Uint32Array(length);
  // Each one's number and one more in a row told by its company and title, or the next free one.
  const rows = new Uint32Array(2 ** Math.ceil(Math.log2(length / FULL + 1)));
  const last = rows.length - 1;
  /** The first job with each number. */
  const firstOf = new Uint32Array(length);
  let count = 0;
  for (let at = 0; at < length; at += 1) {
    const company = companyOf[employer[at] ?? 0] ?? 0;
    let its = 0;
    if (company !== 0) {
      const mixed = Math.imul(Math.imul(company, 0x9e3779b1) ^ (titles[at] ?? 0), 0x85ebca6b);
      let row = (mixed ^ (mixed >>> 15)) & last;
      its = rows[row] ?? 0;
      while (its !== 0 && !isOne(at, firstOf[its - 1] ?? 0)) {
        row = (row + 1) & last;
        its = rows[row] ?? 0;
      }
      if (its === 0) rows[row] = count + 1;
    }
    if (its === 0) {
      firstOf[count] = at;
      count += 1;
      its = count;
    }
    of[at] = its - 1;
  }
  return { of, count };
}

/**
 * Which of the jobs of a list are one: those kept in the browser, which come first, and the table's
 * after them, by the table's own (`theirs`).
 */
export function oneJobWith(
  kept: readonly { company: string; title: string }[],
  { employer, companies, titles, theirs }: TitlesOf & { theirs: OneJob },
): OneJob {
  const of = new Uint32Array(kept.length + theirs.of.length);
  of.set(theirs.of, kept.length);
  const mine = Array.from(titleNumbers(kept.map(({ title }) => title)), (title, at) => ({
    company: companyAsked(kept[at]?.company ?? ''),
    title,
  }));
  // The numbers of the ones whose companies the table has too, which are few.
  const known = new Map<string, number>();
  const wanted = new Set(mine.map(({ company }) => company));
  const isWanted = companies.map((company) => wanted.has(company));
  const keyOf = (company: string, title: number) => `${String(title)} ${company}`;
  if (isWanted.includes(true)) {
    for (let at = 0; at < theirs.of.length; at += 1) {
      const its = employer[at] ?? 0;
      if (isWanted[its] !== true) continue;
      known.set(keyOf(companies[its] ?? '', titles[at] ?? 0), theirs.of[at] ?? 0);
    }
  }
  let { count } = theirs;
  for (const [at, { company, title }] of mine.entries()) {
    const key = keyOf(company, title);
    const its = company === '' ? undefined : known.get(key);
    of[at] = its ?? count;
    if (its !== undefined) continue;
    if (company !== '') known.set(key, count);
    count += 1;
  }
  return { of, count };
}
