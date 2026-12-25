import { useCallback, useEffect, useState } from 'react';
import { searchFrom, searchQuery, type JobSearch } from '../../jobs/search';
import { hrefOf, openOf, queryOf } from '../router';
import type { JobsOrder } from './fit-order';

/** The search the page's address holds now. */
const searchNow = () => searchFrom(queryOf(location.hash));

/** The order the page's address holds now, where one was chosen; none where it's the page's own. */
const orderNow = (): JobsOrder | undefined => {
  const order = queryOf(location.hash).get('order');
  return order === 'fit' || order === 'newest' ? order : undefined;
};

/**
 * The Jobs page's address with this search, the order chosen where one was, and the job open on
 * it, where one is: `#/jobs/<id>?role=designer&order=fit`, so back from a job finds the list as
 * it was.
 */
export function jobsAddress(search: JobSearch, open?: string, order?: JobsOrder): string {
  const query = searchQuery(search);
  if (order !== undefined) query.set('order', order);
  const words = query.toString();
  const page = hrefOf('jobs', open);
  return words === '' ? page : `${page}?${words}`;
}

/**
 * Puts the list in the address in place of what's there. Replacing the address fires no
 * "hashchange", so nothing reads it back. A job open beside the list stays open.
 */
const write = (search: JobSearch, order: JobsOrder | undefined) => {
  history.replaceState(history.state, '', jobsAddress(search, openOf(location.hash), order));
};

/** Opens a job in place of the one the address opens, the list as it was. */
export const openInstead = (id: string): void => {
  location.replace(jobsAddress(searchNow(), id, orderNow()));
};

/** The Jobs list as its address keeps it, and a way to change each part. */
export interface JobsList {
  search: JobSearch;
  /** The order chosen in the pill; none where the page's own is kept. */
  order: JobsOrder | undefined;
  setSearch: (search: JobSearch) => void;
  setOrder: (order: JobsOrder) => void;
}

/**
 * The Jobs page's search and order, kept in its address (`#/jobs?role=designer&order=fit`) so
 * back, a bookmark and a reload keep them. Each change replaces the address rather than adding
 * to the history, so back leaves the page rather than stepping through letters. An address
 * changed from outside, by back or a link, is the list. What's typed is kept as typed: the
 * address is written from it, never read back into the field.
 */
export function useJobsAddress(): JobsList {
  const [search, setSearch] = useState(searchNow);
  const [order, setOrder] = useState(orderNow);
  useEffect(() => {
    const followed = () => {
      setSearch(searchNow());
      setOrder(orderNow());
    };
    addEventListener('hashchange', followed);
    return () => {
      removeEventListener('hashchange', followed);
    };
  }, []);
  const changeSearch = useCallback(
    (next: JobSearch) => {
      setSearch(next);
      write(next, order);
    },
    [order],
  );
  const changeOrder = useCallback(
    (next: JobsOrder) => {
      setOrder(next);
      write(search, next);
    },
    [search],
  );
  return { search, order, setSearch: changeSearch, setOrder: changeOrder };
}
