/** The longest a profile's name may be, as the profile keeps it. */
export const NAME_LONGEST = 80;

/** A name as it's compared with another's: "Design lead " and "design lead" are the same. */
const plain = (name: string) => name.trim().toLocaleLowerCase();

/**
 * What's wrong with a profile's name, said under its field: none given, or one another profile
 * has, as the select couldn't tell the two apart. Nothing where it's fine.
 */
export function nameProblem(name: string, others: readonly string[]): string | undefined {
  if (name.trim() === '') return 'Give this profile a name.';
  if (others.some((other) => plain(other) === plain(name))) {
    return 'Another profile has that name. Give this one its own.';
  }
  return undefined;
}
