/**
 * A read by address, made once while it's under way or has worked, so callers asking at the same
 * time, or later, share it. A read that gave nothing (a board that timed out, a network error) isn't
 * kept, so the next caller reads it again.
 */
export function readOnce<T>(
  read: (address: string) => Promise<T | undefined>,
): (address: string) => Promise<T | undefined> {
  const reads = new Map<string, Promise<T | undefined>>();
  return (address) => {
    const known = reads.get(address);
    if (known !== undefined) return known;
    const reading = read(address).then(
      (value) => {
        if (value === undefined && reads.get(address) === reading) reads.delete(address);
        return value;
      },
      (error: unknown) => {
        if (reads.get(address) === reading) reads.delete(address);
        throw error;
      },
    );
    reads.set(address, reading);
    return reading;
  };
}
