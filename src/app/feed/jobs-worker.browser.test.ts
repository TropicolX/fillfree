import { expect, it, onTestFinished, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { jobsInWorker, withJobsInWorker } from './jobs-worker';

/* The Jobs page's jobs in a real worker: one that answers, and ones that can't. */

/** The address of a script that says this. */
const scriptOf = (says: string) => {
  const address = URL.createObjectURL(new Blob([says], { type: 'text/javascript' }));
  onTestFinished(() => {
    URL.revokeObjectURL(address);
  });
  return address;
};
const ANSWERS = `
  onmessage = ({ data }) => {
    if (data.is === 'read') {
      const known = { times: 0, hasOrder: false };
      postMessage({ is: 'answer', id: data.id, answer: { read: { here: 32 }, known } });
    } else if (data.ask.what === 'jobAt') {
      postMessage({ is: 'answer', id: data.id, answer: { job: 7 } });
    } else {
      setTimeout(() => { throw new Error('No memory left.'); });
    }
  };
`;

it('asks the worker of its jobs, and says so where it breaks', async () => {
  const logged: [LogLevel, string][] = [];
  onTestFinished(setLogSink((level, message) => logged.push([level, message])));
  const jobs = await jobsInWorker(scriptOf(ANSWERS))({ since: 0 });
  expect(jobs.read.here).toBe(32);
  expect(await jobs.jobAt('7')).toEqual({ job: 7 });
  expect(logged).toEqual([]);
  await expect(jobs.all()).rejects.toThrow('No memory left.');
  expect(logged).toEqual([['error', 'Jobs: the list’s worker broke']]);
});

it('fails to read them where it doesn’t load, each time they’re asked for', async () => {
  const logged: [LogLevel, string][] = [];
  onTestFinished(setLogSink((level, message) => logged.push([level, message])));
  const address = scriptOf('');
  URL.revokeObjectURL(address);
  const read = jobsInWorker(address);
  await expect(read({ since: 0 })).rejects.toThrow('The worker didn’t start.');
  await expect(read({ since: 0 })).rejects.toThrow('The worker didn’t start.');
  expect(logged).toHaveLength(2);
});

it('lets go of a worker that’s for one thing once that’s done, or has failed', async () => {
  const terminate = vi.spyOn(Worker.prototype, 'terminate');
  onTestFinished(() => {
    terminate.mockRestore();
  });
  const script = scriptOf(ANSWERS);
  await withJobsInWorker(script, async (read) => {
    expect((await read({ since: 0 })).read.here).toBe(32);
    expect(terminate).not.toHaveBeenCalled();
  });
  expect(terminate).toHaveBeenCalledOnce();
  const failing = withJobsInWorker(script, async (read) => {
    await read({ since: 0 });
    throw new Error('Nothing could be kept.');
  });
  await expect(failing).rejects.toThrow('Nothing could be kept.');
  expect(terminate).toHaveBeenCalledTimes(2);
});
