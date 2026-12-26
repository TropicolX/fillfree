/** Where one page of a list is in it. */
export interface PageOf {
  /** Which page it is, from 1. */
  page: number;
  /** How many pages there are: one for a list with nothing in it. */
  pages: number;
  /** The list's items on it, from the first to just before the last. */
  from: number;
  to: number;
}

/** The page asked for of a list of `count`, `size` to a page: the last where there are fewer. */
export function pageOf(asked: number, count: number, size: number): PageOf {
  const pages = Math.max(1, Math.ceil(count / size));
  const page = Math.min(Math.max(1, asked), pages);
  const from = (page - 1) * size;
  return { page, pages, from, to: Math.min(count, from + size) };
}

/** The most places a row of page numbers has, so the numbers don't shift as pages are turned. */
const PLACES = 7;

/** The numbers shown at an end of a longer row, before the gap. */
const AT_AN_END = PLACES - 2;

const numbers = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, at) => from + at);

/**
 * The page numbers to show, in order, `gap` where some are left out: every one where they fit;
 * else the first and the last, with the five nearest an end, or the page they're on with one each
 * side.
 */
export function pageNumbers(page: number, pages: number): (number | 'gap')[] {
  if (pages <= PLACES) return numbers(1, pages);
  if (page < AT_AN_END) return [...numbers(1, AT_AN_END), 'gap', pages];
  if (page > pages - AT_AN_END + 1) return [1, 'gap', ...numbers(pages - AT_AN_END + 1, pages)];
  return [1, 'gap', ...numbers(page - 1, page + 1), 'gap', pages];
}
