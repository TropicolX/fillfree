import { useCallback, useEffect, useState } from 'react';
import { searchFrom, searchQuery, type JobSearch } from '../../jobs/search';
import { hrefOf, openOf, queryOf } from '../router';
import type { JobsOrder } from '../../job-board/job-list';

/** The search the page's address holds now. */
const searchNow = () => searchFrom(queryOf(location.hash));

/** The order the page's address holds now, where one was chosen; none where it's the page's own. */
const orderNow = (): JobsOrder | undefined => {
  const order = queryOf(location.hash).get('order');
  return order === 'fit' || order === 'newest' ? order : undefined;
};

/** The page of the list the address holds now: the first where it names none there could be. */
const pageNow = (): number => {
  const page = Number(queryOf(location.hash).get('page'));
  return Number.isSafeInteger(page) && page > 1 ? page : 1;
};

/** Where in the list an address is: the job open, the order chosen and the page, where they are. */
export interface InList {
  open?: string | undefined;
  order?: JobsOrder | undefined;
  page?: number | undefined;
}

/**
 * The Jobs page's address with this search, the order chosen where one was, the page of the list
 * after its first, and the job open on it, where one is:
 * `#/jobs/<id>?role=designer&order=fit&page=2`, so back from a job finds the list as it was.
 */
export function jobsAddress(search: JobSearch, { open, order, page = 1 }: InList = {}): string {
  const query = searchQuery(search);
  if (order !== undefined) query.set('order', order);
  if (page > 1) query.set('page', String(page));
  const words = query.toString();
  const address = hrefOf('jobs', open);
  return words === '' ? address : `${address}?${words}`;
}

/**
 * Puts the list, from its first page, in the address in place of what's there. Replacing the
 * address fires no "hashchange", so nothing reads it back. A job open beside the list stays open.
 */
const write = (search: JobSearch, order: JobsOrder | undefined) => {
  const open = openOf(location.hash);
  history.replaceState(history.state, '', jobsAddress(search, { open, order }));
};

/** Opens a job in place of the one the address opens, the list as it was. */
export const openInstead = (id: string): void => {
  location.replace(jobsAddress(searchNow(), { open: id, order: orderNow(), page: pageNow() }));
};

/** The Jobs list as its address keeps it, and a way to change each part. */
export interface JobsList {
  search: JobSearch;
  /** The order chosen in the pill; none where the page's own is kept. */
  order: JobsOrder | undefined;
  /** The page asked for, which can be past the last. */
  page: number;
  /** Each change to the search or the order goes to the first page, as the list is another one. */
  setSearch: (search: JobSearch) => void;
  setOrder: (order: JobsOrder) => void;
  /** Goes to the first page, for jobs that come in at the list's top. */
  toFirstPage: () => void;
}

/**
 * The Jobs page's search, order and page, kept in its address
 * (`#/jobs?role=designer&order=fit&page=2`) so back, a bookmark and a reload keep them. Each change
 * to the search or the order replaces the address rather than adding to the history, so back leaves
 * the page rather than stepping through letters. An address changed from outside, by back or a
 * link, as each page of the list is, is the list. What's typed is kept as typed: the address is
 * written from it, never read back into the field.
 */
export function useJobsAddress(): JobsList {
  const [search, setSearch] = useState(searchNow);
  const [order, setOrder] = useState(orderNow);
  const [page, setPage] = useState(pageNow);
  useEffect(() => {
    const followed = () => {
      // The same search stays the one it is, as a job opened from the list or a page of it turned
      // changes the address too, and what's asked of that search would be asked again.
      setSearch((before) => {
        const next = searchNow();
        return String(searchQuery(before)) === String(searchQuery(next)) ? before : next;
      });
      setOrder(orderNow());
      setPage(pageNow());
    };
    addEventListener('hashchange', followed);
    return () => {
      removeEventListener('hashchange', followed);
    };
  }, []);
  const changeSearch = useCallback(
    (next: JobSearch) => {
      setSearch(next);
      setPage(1);
      write(next, order);
    },
    [order],
  );
  const changeOrder = useCallback(
    (next: JobsOrder) => {
      setOrder(next);
      setPage(1);
      write(search, next);
    },
    [search],
  );
  const toFirstPage = useCallback(() => {
    setPage(1);
    write(search, order);
  }, [search, order]);
  return { search, order, page, setSearch: changeSearch, setOrder: changeOrder, toFirstPage };
}
