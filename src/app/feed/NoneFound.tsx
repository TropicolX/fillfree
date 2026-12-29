import { Failure } from '../../errors/Failure';
import { inEveryCountry, type JobSearch } from '../../jobs/search';
import { figure } from '../../lib/written-in';
import { NothingFound } from '../../ui/components/States';
import { lookFailure, onwards } from './LookForThem';
import { noneFound, type NoneOf } from './none-words';
import styles from './feed.module.css';

/*
 * The list's place with no job in it (DESIGN 7, "Every job there is" and "A company by its name"):
 * why there's none, and the way to some.
 */

export function NoneFound({
  of,
  search,
  onSearch,
  onClear,
  onLook,
}: {
  of: NoneOf;
  search: JobSearch;
  /** Looks for something else in its place. */
  onSearch: (search: JobSearch) => void;
  onClear: () => void;
  /** Looks for the company they may have named. */
  onLook: () => void;
}) {
  const { title, says } = noneFound(of);
  const { elsewhere, company, isSearch, looking } = of;
  const clear = { label: 'Clear search', onPress: onClear };
  const show = (label: string, search: JobSearch) => ({
    label,
    onPress: () => {
      onSearch(inEveryCountry(search));
    },
  });
  if (elsewhere > 0) {
    return (
      <NothingFound
        title={title}
        action={show('Show them', search)}
        after={isSearch ? clear : undefined}
      >
        {says}
      </NothingFound>
    );
  }
  if (company !== undefined) {
    const { name, count } = company;
    const all = count === 1 ? 'Show it' : `Show all ${figure(count)}`;
    return (
      <NothingFound title={title} action={show(all, { role: `at ${name}` })} after={clear}>
        {says}
      </NothingFound>
    );
  }
  if (looking === undefined) {
    return (
      <NothingFound title={title} action={clear}>
        {says}
      </NothingFound>
    );
  }
  const error = lookFailure(looking);
  return (
    <>
      <NothingFound title={title} action={onwards(looking, onLook)} after={clear}>
        {says}
      </NothingFound>
      {error && (
        <div className={styles['unlooked']}>
          <Failure error={error} step="jobs" className={styles['problem']} />
        </div>
      )}
    </>
  );
}
