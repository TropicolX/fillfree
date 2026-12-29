import { Failure } from '../../errors/Failure';
import type { Pointed } from '../../feed/pointed-at';
import { inEveryCountry, type JobSearch } from '../../jobs/search';
import { figure } from '../../lib/written-in';
import { Button } from '../../ui/components/Button';
import { NothingFound } from '../../ui/components/States';
import { asksWhere, lookFailure } from './look-for-words';
import { onwards } from './LookForThem';
import { LookThere } from './LookThere';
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
  /** Looks for the company they may have named, by that or where they point to. */
  onLook: (pointed?: Pointed) => void;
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
  if (asksWhere(looking)) {
    const another = (
      <Button variant="link" onPress={onClear}>
        {clear.label}
      </Button>
    );
    return (
      <NothingFound
        title={title}
        ask={<LookThere looking={looking} onLook={onLook} after={another} />}
      >
        {says}
      </NothingFound>
    );
  }
  const error = lookFailure(looking);
  const look = onwards(looking, () => {
    onLook();
  });
  return (
    <>
      <NothingFound title={title} action={look} after={clear}>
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
