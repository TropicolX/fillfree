import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { READ_WITHIN, readAsItOpens } from './read-as-it-opens';

/* The Interviews page's read of their calendars as it opens. */

let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

/** A read that ends when the test says. */
function held() {
  let end: () => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const done = new Promise<void>((resolve, reject) => {
    end = resolve;
    fail = reject;
  });
  return { done, end, fail };
}

describe('the read as the Interviews page opens', () => {
  it('reads each calendar not read in the last ten minutes, once at a time', async () => {
    let read = held();
    const readEach = vi.fn(() => read.done);
    const open = readAsItOpens({ readEach });

    open();
    open();

    expect(readEach.mock.calls).toEqual([[READ_WITHIN]]);
    expect(READ_WITHIN).toBe(600_000);
    const first = read;
    read = held();
    first.end();
    // Once the read and what follows it are over.
    await new Promise((resolve) => setTimeout(resolve, 0));
    open();

    expect(readEach).toHaveBeenCalledTimes(2);
  });

  it('logs a read that fails, and reads again the next time it opens', async () => {
    const read = held();
    const readEach = vi.fn(() => read.done);
    const open = readAsItOpens({ readEach });

    open();
    read.fail(new Error('The database closed'));

    await vi.waitFor(() => {
      expect(logged).toEqual([
        {
          level: 'warn',
          message: 'Interviews: the calendars couldn’t be read as the page opened',
        },
      ]);
    });
    open();
    expect(readEach).toHaveBeenCalledTimes(2);
  });
});
