/**
 * Does something for each of some files, by name, so many at once: such as fetching it. Where that
 * fails the rest are still done, but by fewer each time, so a host that's down is asked for no more
 * than are at once. Gives why, for each that it failed for, or wasn't done as it had for others.
 */
export async function bring(
  names: readonly string[],
  atOnce: number,
  one: (name: string) => Promise<void>,
): Promise<ReadonlyMap<string, unknown>> {
  const left = [...names];
  const failed = new Map<string, unknown>();
  const work = async () => {
    for (let name = left.shift(); name !== undefined; name = left.shift()) {
      try {
        await one(name);
      } catch (error) {
        failed.set(name, error);
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  const [why] = failed.values();
  for (const name of left) failed.set(name, why);
  return failed;
}
