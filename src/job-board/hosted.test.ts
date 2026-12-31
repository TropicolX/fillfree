import { expect, it } from 'vitest';
import { bytesOf } from './hosted';

/** An answer that comes in these pieces, its host saying it's so big. */
const inPieces = (pieces: readonly number[][], size?: number) => {
  const left = [...pieces];
  const body = new ReadableStream({
    pull: (to) => {
      const next = left.shift();
      if (next === undefined) to.close();
      else to.enqueue(new Uint8Array(next));
    },
  });
  return new Response(body, {
    ...(size !== undefined && { headers: { 'content-length': String(size) } }),
  });
};
const read = async (answer: Response) => {
  const shares: number[] = [];
  const bytes = await bytesOf(answer, (share) => shares.push(share));
  return { bytes: [...bytes], shares };
};

it('gives what a file holds, and says as it comes how much of it has', async () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8];
  expect(await read(inPieces([[1, 2], [3], [4, 5, 6, 7, 8]], 8))).toEqual({
    ...{ bytes: all, shares: [0.25, 0.375, 1] },
  });
  // One the browser unpacks as it comes is bigger than it was said to be.
  expect((await read(inPieces([[1, 2, 3], all], 6))).shares).toEqual([0.5, 1]);
});

it('says nothing of one whose size isn’t known, or that holds nothing', async () => {
  expect(await read(inPieces([[1], [2, 3]]))).toEqual({ bytes: [1, 2, 3], shares: [] });
  expect(await read(new Response(null))).toEqual({ bytes: [], shares: [] });
});
