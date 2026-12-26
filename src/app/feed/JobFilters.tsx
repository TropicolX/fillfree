import { useMemo } from 'react';
import type { Workplace } from '../../jobs/facts';
import type { ListedJob } from '../../job-board/listed';
import {
  currenciesAmong,
  movingAmong,
  sourcesAmong,
  type JobSearch,
  type Level,
  type Moving,
  type Posted,
} from '../../jobs/search';
import { figure } from '../../lib/written-in';
import { FilterPicks, FilterPill, type FilterOption } from './FilterPill';
import { PayFilter } from './PayFilter';
import styles from './search.module.css';

/*
 * The Jobs list's filters (SPEC 4.3; DESIGN 7, "Heads that step back once learned"): pills over
 * the list, the ones used most first, a group named "Filters".
 */

const WAYS: readonly FilterOption<Workplace>[] = [
  { id: 'remote', label: 'Remote' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'onsite', label: 'On site' },
];

const LEVELS: readonly FilterOption<Level>[] = [
  { id: 'intern', label: 'Intern' },
  { id: 'graduate', label: 'New graduate' },
  { id: 'junior', label: 'Junior' },
  { id: 'mid', label: 'Mid-level' },
  { id: 'senior', label: 'Senior' },
  { id: 'lead', label: 'Lead, staff or principal', short: 'Lead' },
  { id: 'director', label: 'Director or above', short: 'Director' },
];

/** "Visa and moving": each choice in the list, and on the pill once chosen. */
const MOVING: readonly (FilterOption<Moving> & { short: string })[] = [
  { id: 'sponsors', label: 'Sponsors a visa', short: 'Sponsors a visa' },
  { id: 'helps', label: 'Helps with moving', short: 'Helps with moving' },
  { id: 'either', label: 'Either of them', short: 'Visa or moving' },
  { id: 'not-ruled-out', label: 'Doesn’t rule out a visa', short: 'Visa not ruled out' },
];

const POSTED: readonly FilterOption<Posted>[] = [
  { id: 'day', label: 'Past day' },
  { id: '3-days', label: 'Past 3 days' },
  { id: 'week', label: 'Past week' },
  { id: 'month', label: 'Past month' },
];

export function JobFilters({
  search,
  jobs,
  onChange,
}: {
  search: JobSearch;
  /** Every job, for what the filters offer. */
  jobs: readonly ListedJob[];
  onChange: (search: JobSearch) => void;
}) {
  // A part set to nothing is unset: the search and its address read it so.
  const set = (part: Partial<JobSearch>) => {
    onChange({ ...search, ...part });
  };
  const sources = useMemo(() => sourcesAmong(jobs), [jobs]);
  const moving = useMemo(() => movingAmong(jobs), [jobs]);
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
    <div role="group" aria-label="Filters" className={styles['filters']}>
      <FilterPill
        name="Way of working"
        any="Any way of working"
        options={WAYS}
        value={search.work}
        onChange={(work) => {
          set({ work });
        }}
      />
      <FilterPicks
        name="Level"
        any="Any level"
        many="levels"
        options={LEVELS}
        values={search.levels}
        onChange={(levels) => {
          set({ levels });
        }}
      />
      {(moving !== undefined || search.moving !== undefined) && (
        <FilterPill
          name="Visa and moving"
          any="Any job"
          options={MOVING.map((option) => ({
            ...option,
            label: `${option.label} (${figure(moving?.[option.id] ?? 0)})`,
          }))}
          note="As each posting says. Most don’t say."
          value={search.moving}
          onChange={(chosen) => {
            set({ moving: chosen });
          }}
        />
      )}
      <PayFilter search={search} currencies={currencies} onChange={set} />
      <FilterPill
        name="Posted"
        any="Any time"
        options={POSTED}
        value={search.posted}
        onChange={(posted) => {
          set({ posted });
        }}
      />
      <FilterPill
        name="Found on"
        any="Anywhere"
        options={foundOn}
        value={search.foundOn}
        onChange={(found) => {
          set({ foundOn: found });
        }}
      />
    </div>
  );
}
