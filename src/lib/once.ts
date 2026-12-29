/** Works something out the first time it's asked for. */
export function once<T>(work: () => T): () => T {
  let made: { is: T } | undefined;
  return () => (made ??= { is: work() }).is;
}
