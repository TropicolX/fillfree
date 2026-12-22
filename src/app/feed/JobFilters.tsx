import { useMemo } from 'react';
import type { Workplace } from '../../jobs/facts';
import type { Job } from '../../jobs/job';
import {
  currenciesAmong,
  sourcesAmong,
  type JobSearch,
  type Level,
  type Posted,
} from '../../jobs/search';
import { figure } from '../../lib/written-in';
import { FilterPill, type FilterOption } from './FilterPill';
import { PayFilter } from './PayFilter';
import styles from './search.module.css';

/*
 * The Jobs list's filters (SPEC 4.3; DESIGN 7, "Heads that step back once learned"): pills on the
 * list's count line, in the order SPEC names them, a group named "Filters".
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

export function JobFilters({
  className,
  search,
  jobs,
  onChange,
}: {
  className?: string | undefined;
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
    <div
      role="group"
      aria-label="Filters"
      className={[styles['filters'], className].filter(Boolean).join(' ')}
    >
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
  );
}
