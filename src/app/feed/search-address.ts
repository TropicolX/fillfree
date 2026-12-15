import { useCallback, useEffect, useState } from 'react';
import { searchFrom, searchQuery, type JobSearch } from '../../jobs/search';
import { hrefOf, openOf, queryOf } from '../router';
import type { JobsOrder } from './fit-order';

/** The search the page's address holds now. */
const searchNow = () => searchFrom(queryOf(location.hash));

/** The order the page's address holds now: best fit first only where it says so. */
const orderNow = (): JobsOrder =>
  queryOf(location.hash).get('order') === 'fit' ? 'fit' : 'newest';

/**
 * The Jobs page's address with this search and order, and the job open on it, where one is:
 * `#/jobs/<id>?role=designer&order=fit`, so back from a job finds the list as it was.
 */
export function jobsAddress(search: JobSearch, open?: string, order: JobsOrder = 'newest'): string {
  const query = searchQuery(search);
  if (order === 'fit') query.set('order', 'fit');
  const words = query.toString();
  const page = hrefOf('jobs', open);
  return words === '' ? page : `${page}?${words}`;
}

/**
 * Puts the list in the address in place of what's there. Replacing the address fires no
 * "hashchange", so nothing reads it back. A job open beside the list stays open.
 */
const write = (search: JobSearch, order: JobsOrder) => {
  history.replaceState(history.state, '', jobsAddress(search, openOf(location.hash), order));
};

/** The Jobs list as its address keeps it, and a way to change each part. */
export interface JobsList {
  search: JobSearch;
  order: JobsOrder;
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
