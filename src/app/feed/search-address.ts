import { useCallback, useEffect, useState } from 'react';
import { searchFrom, searchQuery, type JobSearch } from '../../jobs/search';
import { queryOf } from '../router';

/** The search the page's address holds now. */
const searchNow = () => searchFrom(queryOf(location.hash));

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
    const query = searchQuery(next).toString();
    // Replacing the address fires no "hashchange", so nothing reads it back.
    history.replaceState(history.state, '', `#/jobs${query === '' ? '' : `?${query}`}`);
  }, []);
  return [search, change];
}
