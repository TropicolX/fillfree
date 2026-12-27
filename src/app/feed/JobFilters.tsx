import { useMemo } from 'react';
import { shortCountryName } from '../../bank/standing';
import { Workplace } from '../../jobs/facts';
import type { ListedJob } from '../../job-board/listed';
import {
  askingOnlyFor,
  currenciesAmong,
  languageWords,
  movingAmong,
  sourcesAmong,
  type JobSearch,
  type LanguagesOf,
  type Level,
  type Moving,
  type Posted,
  withEnglish,
} from '../../jobs/search';
import { figure } from '../../lib/written-in';
import { FilterPicks, FilterPill, type FilterOption } from './FilterPill';
import { PayFilter } from './PayFilter';
import styles from './search.module.css';

/*
 * The Jobs list's filters (SPEC 4.3; DESIGN 7, "Heads that step back once learned"): pills over
 * the list, the ones used most first, a group named "Filters".
 */

/** The ways of working, with remote from each country there is to choose, by its code. */
const waysFrom = (countries: readonly string[]): readonly FilterOption<string>[] => [
  { id: 'remote', label: 'Remote' },
  ...countries.map((code) => ({ id: code, label: `Remote from ${shortCountryName(code)}` })),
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
  { id: 'could', label: 'Could sponsor a visa', short: 'Could sponsor' },
  { id: 'helps', label: 'Helps with moving', short: 'Helps with moving' },
  { id: 'either', label: 'Sponsors or helps', short: 'Visa or moving' },
  { id: 'not-ruled-out', label: 'Doesn’t rule out a visa', short: 'Visa not ruled out' },
];

const POSTED: readonly FilterOption<Posted>[] = [
  { id: 'day', label: 'Past day' },
  { id: '3-days', label: 'Past 3 days' },
  { id: 'week', label: 'Past week' },
  { id: 'month', label: 'Past month' },
];

const NONE_KNOWN: readonly string[] = [];

/**
 * "Language" (DESIGN 7, "The language a job needs"): only English, then all they speak where that's
 * more, and the search's own where it's neither, as one saved before their profile changed can be.
 * Nothing where no job asks for a language, unless the search does.
 */
function languageOptions(
  jobs: readonly ListedJob[],
  speaks: readonly string[],
  asked: readonly string[] | undefined,
  languagesOf: LanguagesOf | undefined,
): readonly FilterOption<string>[] | undefined {
  if (asked === undefined && askingOnlyFor(jobs, [], languagesOf) === undefined) return undefined;
  const each = [['English'], withEnglish(speaks), ...(asked === undefined ? [] : [asked])];
  const once = new Map(each.map((languages) => [languages.join(','), languages]));
  return [...once].map(([id, languages]) => ({
    id,
    label: `${languageWords(languages)} (${figure(askingOnlyFor(jobs, languages, languagesOf) ?? jobs.length)})`,
    short: languageWords(languages),
  }));
}

export function JobFilters({
  search,
  jobs,
  home,
  speaks = NONE_KNOWN,
  languagesOf,
  onChange,
}: {
  search: JobSearch;
  /** Every job, for what the filters offer. */
  jobs: readonly ListedJob[];
  /** The country they live in, by its code, where their profile says. */
  home?: string | undefined;
  /** The languages they could work in, where their profile says. */
  speaks?: readonly string[] | undefined;
  /** What each job asks for in languages, where that's known. */
  languagesOf?: LanguagesOf | undefined;
  onChange: (search: JobSearch) => void;
}) {
  // A part set to nothing is unset: the search and its address read it so.
  const set = (part: Partial<JobSearch>) => {
    onChange({ ...search, ...part });
  };
  const sources = useMemo(() => sourcesAmong(jobs), [jobs]);
  const moving = useMemo(() => movingAmong(jobs), [jobs]);
  // One the address names shows too, where they've moved since or never lived there.
  const from = [...new Set([home, search.from].filter((code) => code !== undefined))];
  const currencies = useMemo(() => currenciesAmong(jobs), [jobs]);
  const languages = useMemo(
    () => languageOptions(jobs, speaks, search.languages, languagesOf),
    [jobs, speaks, search.languages, languagesOf],
  );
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
        options={waysFrom(from)}
        note={
          from.length > 0 ? 'Jobs that don’t say where from are only under “Remote”.' : undefined
        }
        value={search.from ?? search.work}
        onChange={(way) => {
          const work = Workplace.options.find((each) => each === way);
          set(
            work === undefined && way !== undefined
              ? { work: 'remote', from: way }
              : { work, from: undefined },
          );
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
          note="As each posting says, and most don’t. “Could” adds employers on the UK’s and the Netherlands’ registers of licensed sponsors."
          value={search.moving}
          onChange={(chosen) => {
            set({ moving: chosen });
          }}
        />
      )}
      {languages !== undefined && (
        <FilterPill
          name="Language"
          any="Any language"
          options={languages}
          note="As each posting says. One written in another language counts as asking for it."
          value={search.languages?.join(',')}
          onChange={(chosen) => {
            set({ languages: chosen?.split(',') });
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
