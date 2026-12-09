import { describe, expect, it } from 'vitest';
import { readOnce } from './read-once';

/* A job's posting, read once while the side panel is open (the why card's hooks and site). */

const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';

/** A read that gives each answer in turn, counting the reads made. */
function reads(...answers: (string | undefined | Error)[]) {
  const made: string[] = [];
  const read = (address: string) => {
    made.push(address);
    const answer = answers[made.length - 1];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  return { made, read };
}

describe('a read made once', () => {
  it('is shared by callers at the same time and later, once it has worked', async () => {
    const { made, read } = reads('the posting');
    const once = readOnce(read);

    const [first, second] = await Promise.all([once(POSTING), once(POSTING)]);
    expect([first, second]).toEqual(['the posting', 'the posting']);
    expect(await once(POSTING)).toBe('the posting');
    expect(made).toEqual([POSTING]);
  });

  it('is made again after one that gave nothing, as a board that timed out', async () => {
    const { made, read } = reads(undefined, 'the posting');
    const once = readOnce(read);

    expect(await once(POSTING)).toBeUndefined();
    expect(await once(POSTING)).toBe('the posting');
    expect(await once(POSTING)).toBe('the posting');
    expect(made).toEqual([POSTING, POSTING]);
  });

  it('is made again after one that failed', async () => {
    const { made, read } = reads(new Error('Offline.'), 'the posting');
    const once = readOnce(read);

    await expect(once(POSTING)).rejects.toThrow('Offline.');
    expect(await once(POSTING)).toBe('the posting');
    expect(made).toEqual([POSTING, POSTING]);
  });
});
