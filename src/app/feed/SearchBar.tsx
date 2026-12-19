import { useMemo, type ReactNode, type Ref } from 'react';
import type { Workplace } from '../../jobs/facts';
import type { Job } from '../../jobs/job';
import {
  currenciesAmong,
  sourcesAmong,
  type JobSearch,
  type Level,
  type Posted,
} from '../../jobs/search';
import { Field } from '../../ui/components/Field';
import { FilterPill, type FilterOption } from './FilterPill';
import { PayFilter } from './PayFilter';
import styles from './search.module.css';
import { figure } from '../../lib/written-in';

/*
 * The Jobs page's search (SPEC 4.3; DESIGN 7, "The Jobs page's search"): "Role or company" and
 * "Where", then the filters as pills, in the order SPEC names them.
 */

const WAYS: readonly FilterOption<Workplace>[] = [
  { id: 'remote', label: 'Remote' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'onsite', label: 'On site' },
];

const LEVELS: readonly FilterOption<Level>[] = [
  { id: 'intern', label: 'Intern' },
  { id: 'junior', label: 'Junior' },
  { id: 'mid', label: 'Mid-level' },
  { id: 'senior', label: 'Senior' },
  { id: 'lead', label: 'Lead, staff or principal' },
  { id: 'director', label: 'Director or above' },
];

const POSTED: readonly FilterOption<Posted>[] = [
  { id: 'day', label: 'Past day' },
  { id: '3-days', label: 'Past 3 days' },
  { id: 'week', label: 'Past week' },
  { id: 'month', label: 'Past month' },
];

export function SearchBar({
  ref,
  saved,
  search,
  jobs,
  onChange,
}: {
  ref?: Ref<HTMLDivElement>;
  /** The saved searches, over the fields. */
  saved?: ReactNode;
  search: JobSearch;
  /** Every job, for what the filters offer. */
  jobs: readonly Job[];
  onChange: (search: JobSearch) => void;
}) {
  // A part set to nothing is unset: the search and its address read it so.
  const set = (part: Partial<JobSearch>) => {
    onChange({ ...search, ...part });
  };
  const sources = useMemo(() => sourcesAmong(jobs), [jobs]);
  const currencies = useMemo(() => currenciesAmong(jobs), [jobs]);
  // A source the address names that no job has now still shows, as what's chosen.
  const foundOn = [
    ...sources,
    ...(search.foundOn === undefined || sources.some(({ value }) => value === search.foundOn)
      ? []
      : [{ value: search.foundOn, count: 0 }]),
  ].map(({ value, count }) => ({
    id: value,
    label: `${value} (${figure(count)})`,
    short: value,
  }));
  return (
    <div ref={ref} role="search" aria-label="Jobs" className={styles['search']}>
      {saved}
      <div className={styles['fields']}>
        <Field
          label="Role or company"
          value={search.role ?? ''}
          onChange={(role) => {
            set({ role: role === '' ? undefined : role });
          }}
        />
        <Field
          label="Where"
          help="A town, a country, or “remote”."
          value={search.where ?? ''}
          onChange={(where) => {
            set({ where: where === '' ? undefined : where });
          }}
        />
      </div>
      <div className={styles['filters']}>
        <FilterPill
          name="Way of working"
          any="Any way of working"
          options={WAYS}
          value={search.work}
          onChange={(work) => {
            set({ work });
          }}
        />
        <FilterPill
          name="Level"
          any="Any level"
          options={LEVELS}
          value={search.level}
          onChange={(level) => {
            set({ level });
          }}
        />
        <PayFilter search={search} currencies={currencies} onChange={set} />
        <FilterPill
          name="Found on"
          any="Anywhere"
          options={foundOn}
          value={search.foundOn}
          onChange={(found) => {
            set({ foundOn: found });
          }}
        />
        <FilterPill
          name="Posted"
          any="Any time"
          options={POSTED}
          value={search.posted}
          onChange={(posted) => {
            set({ posted });
          }}
        />
      </div>
    </div>
  );
}
