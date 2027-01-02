/**
 * What an AI needs (its key, its sign-in, its place among the person's) couldn't be kept on this
 * computer: the AI itself did nothing wrong, and the words that say so aren't about it.
 */
export class NotKeptError extends Error {
  override name = 'NotKeptError';
}

/** A write of it, whose failure says so whatever the browser called it. */
export const keeping = <T>(write: Promise<T>): Promise<T> =>
  write.catch((cause: unknown) => {
    throw new NotKeptError('What the AI needs couldn’t be kept on this computer.', { cause });
  });
