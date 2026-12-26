import { afterAll, describe, expect, it } from 'vitest';
import { setLogSink } from '../../lib/logger';
import { notedOnKeep } from './noted-uses';

/* The kept answers a run in the side panel put in, noted once the application's record is kept. */

const RECORD = { address: 'https://boards.example.com/practice-studio/1' };

const restoreLog = setLogSink(() => undefined);
afterAll(restoreLog);

/** A bank that remembers what was noted in it, and has lost the entries named. */
const bankOf = (...lost: string[]) => {
  const noted: [string, string][] = [];
  return {
    noted,
    bank: {
      recordUse: (id: string, applicationId: string) => {
        if (lost.includes(id)) return Promise.reject(new Error('There’s no such entry.'));
        noted.push([id, applicationId]);
        return Promise.resolve({} as never);
      },
    },
  };
};

describe('the entries a run’s answers came from', () => {
  it('each name the application once its record is kept, one deleted meanwhile left out', async () => {
    const { bank, noted } = bankOf('a2');
    const kept: unknown[] = [];
    const run = notedOnKeep(
      {
        keep: (input) => {
          kept.push(input);
          return Promise.resolve({ id: 'r1' } as never);
        },
      },
      bank,
    );

    await run.filledFrom({ entryId: 'a1' });
    await run.filledFrom({ entryId: 'a2' });
    await run.filledFrom({ entryId: 'a3' });
    // The same answer, asked again on the form's next page.
    await run.filledFrom({ entryId: 'a1' });
    expect(noted).toEqual([]);

    expect(await run.keepRecord(RECORD as never)).toEqual({ id: 'r1' });
    expect(kept).toEqual([RECORD]);
    expect(noted).toEqual([
      ['a1', 'r1'],
      ['a3', 'r1'],
    ]);
  });

  it('note nothing where no record could be kept', async () => {
    const { bank, noted } = bankOf();
    const run = notedOnKeep(
      { keep: () => Promise.reject(new Error('The database is shut.')) },
      bank,
    );

    await run.filledFrom({ entryId: 'a1' });
    await expect(run.keepRecord(RECORD as never)).rejects.toThrow('The database is shut.');
    expect(noted).toEqual([]);
  });
});
