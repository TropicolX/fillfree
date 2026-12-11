import { useCallback, useEffect, useState } from 'react';
import { searchFrom, searchQuery, type JobSearch } from '../../jobs/search';
import { hrefOf, openOf, queryOf } from '../router';

/** The search the page's address holds now. */
const searchNow = () => searchFrom(queryOf(location.hash));

/**
 * The Jobs page's address with this search, and the job open on it, where one is:
 * `#/jobs/<id>?role=designer`, so back from a job finds the list as it was searched.
 */
export function jobsAddress(search: JobSearch, open?: string): string {
  const query = searchQuery(search).toString();
  const page = hrefOf('jobs', open);
  return query === '' ? page : `${page}?${query}`;
}

/**
 * The Jobs page's search, kept in its address (`#/jobs?role=designer`) so back, a bookmark and a
 * reload keep it. Each change replaces the address rather than adding to the history, so back
 * leaves the page rather than stepping through letters. An address changed from outside, by back
 * or a link, is the search. What's typed is kept as typed: the address is written from it, never
 * read back into the field.
 */
export function useSearchAddress(): [JobSearch, (search: JobSearch) => void] {
  const [search, setSearch] = useState(searchNow);
  useEffect(() => {
    const followed = () => {
      setSearch(searchNow());
    };
    addEventListener('hashchange', followed);
    return () => {
      removeEventListener('hashchange', followed);
    };
  }, []);
  const change = useCallback((next: JobSearch) => {
    setSearch(next);
    // Replacing the address fires no "hashchange", so nothing reads it back. A job open beside
    // the list stays open.
    history.replaceState(history.state, '', jobsAddress(next, openOf(location.hash)));
  }, []);
  return [search, change];
}
