import type { ReactNode, Ref } from 'react';
import type { SearchedBy } from '../../job-board/job-list';
import type { JobSearch } from '../../jobs/search';
import { Field } from '../../ui/components/Field';
import styles from './search.module.css';

/*
 * The Jobs page's search (SPEC 4.3; DESIGN 7, "Heads that step back once learned"): "Role or
 * company" and "Where" on one row, each named inside it while empty, with a mark at its start. The
 * filters are the list's, over it (`JobFilters`).
 */

export function SearchBar({
  ref,
  saved,
  search,
  onChange,
  onReach,
}: {
  ref?: Ref<HTMLDivElement>;
  /** The saved searches, over the fields. */
  saved?: ReactNode;
  search: JobSearch;
  onChange: (search: JobSearch) => void;
  /** Told as someone goes to a field, before there's anything in it. */
  onReach: (by: SearchedBy) => void;
}) {
  // A part set to nothing is unset: the search and its address read it so.
  const set = (part: Partial<JobSearch>) => {
    onChange({ ...search, ...part });
  };
  return (
    <div ref={ref} role="search" aria-label="Jobs" className={styles['search']}>
      {saved}
      <div className={styles['fields']}>
        <Field
          aria-label="Role or company"
          placeholder="Role or company"
          start={<SearchMark />}
          value={search.role ?? ''}
          onChange={(role) => {
            set({ role: role === '' ? undefined : role });
          }}
          onFocus={() => {
            onReach('role');
          }}
        />
        <Field
          aria-label="Where"
          placeholder="Where: a town, a country, or remote"
          start={<PinMark />}
          value={search.where ?? ''}
          onChange={(where) => {
            set({ where: where === '' ? undefined : where });
          }}
          onFocus={() => {
            onReach('where');
          }}
        />
      </div>
    </div>
  );
}

/** A magnifier, at the start of a field that searches. */
export function SearchMark() {
  return (
    <svg viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5 20 20" />
    </svg>
  );
}

/** A map pin, at the start of "Where". */
function PinMark() {
  return (
    <svg viewBox="0 0 24 24" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
