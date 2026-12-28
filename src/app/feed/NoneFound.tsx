import { inEveryCountry, type JobSearch } from '../../jobs/search';
import { figure } from '../../lib/written-in';
import { NothingFound } from '../../ui/components/States';
import { noneFound, type NoneOf } from './none-words';

/*
 * The list's place with no job in it (DESIGN 7, "Every job there is" and "A company by its name"):
 * why there's none, and the way to some.
 */

export function NoneFound({
  of,
  search,
  onSearch,
  onClear,
}: {
  of: NoneOf;
  search: JobSearch;
  /** Looks for something else in its place. */
  onSearch: (search: JobSearch) => void;
  onClear: () => void;
}) {
  const { title, says } = noneFound(of);
  const { elsewhere, company, isSearch } = of;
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
  if (company === undefined) {
    return (
      <NothingFound title={title} action={clear}>
        {says}
      </NothingFound>
    );
  }
  const { name, count } = company;
  const all = count === 1 ? 'Show it' : `Show all ${figure(count)}`;
  return (
    <NothingFound title={title} action={show(all, { role: `at ${name}` })} after={clear}>
      {says}
    </NothingFound>
  );
}
