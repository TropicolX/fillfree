import { expect, it, onTestFinished, vi } from 'vitest';
import { type BoardComing, comingNow, comingTeller, openJobsOf } from './coming';

/* How far the job board's files have come, told from the background to a page. */

/** So many jobs, all on one shelf, so much of them here. */
const some = (jobs: number, share: number): BoardComing => ({
  ...{ jobs, share, fit: share },
  shelves: [{ shelf: 'SE', jobs, share }],
});

it('is told to a page that listens, no oftener than ten times a second, the last of each at least', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { tell, close } = comingTeller();
  const page = comingNow();
  onTestFinished(() => {
    close();
    page.close();
    vi.useRealTimers();
  });
  expect(page.value()).toBeUndefined();
  const heard: (BoardComing | undefined)[] = [];
  const leave = page.subscribe(() => heard.push(page.value()));

  /** What's told crosses its channel in a moment or two; `vi.waitFor` would move the clock on. */
  const crossed = async () => {
    for (let moment = 0; moment < 20; moment += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  const hears = async (shares: number[]) => {
    await crossed();
    expect(heard.map((one) => one?.share)).toEqual(shares);
  };
  // The first at once, then the last of those that came too soon after it.
  for (const share of [0, 0.1, 0.2]) tell(some(9, share));
  await hears([0]);
  vi.advanceTimersByTime(99);
  tell(some(9, 0.3));
  vi.advanceTimersByTime(1);
  await hears([0, 0.3]);
  vi.advanceTimersByTime(50);
  tell(some(9, 1));
  vi.advanceTimersByTime(50);
  await hears([0, 0.3, 1]);
  expect(page.value()).toEqual(some(9, 1));
  // With nothing more to tell it waits for none, and the next is told at once.
  vi.advanceTimersByTime(100);
  expect(vi.getTimerCount()).toBe(0);
  tell(some(9, 0.5));
  await hears([0, 0.3, 1, 0.5]);

  // One that's left isn't told, though the last is still there to read.
  leave();
  vi.advanceTimersByTime(100);
  tell(some(10, 0));
  await crossed();
  expect(page.value()).toEqual(some(10, 0));
  expect(heard).toHaveLength(4);
  // Nothing is left to tell once it's closed.
  close();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps to what it was where something else is said on its channel', async () => {
  const { tell, close } = comingTeller();
  const other = new BroadcastChannel('board-coming');
  const page = comingNow();
  onTestFinished(() => {
    close();
    page.close();
    other.close();
  });
  let heard = 0;
  page.subscribe(() => (heard += 1));
  other.postMessage({ ...some(9, 1), share: 4 });
  tell(some(9, 1));
  await vi.waitFor(() => {
    expect(page.value()).toEqual(some(9, 1));
  });
  expect(heard).toBe(1);
});

it('says how many open jobs there’ll be and how much of them is here, but for the countries left out', () => {
  const told = {
    ...some(9, 0.1),
    shelves: [
      { shelf: 'SE', jobs: 3000, share: 1 },
      { shelf: 'DE', jobs: 1000, share: 0 },
      { shelf: 'others', jobs: 2000, share: 0.5 },
    ],
  };
  expect(openJobsOf(told)).toEqual({ all: 6000, share: 4000 / 6000 });
  expect(openJobsOf(told, ['SE'])).toEqual({ all: 3000, share: 1000 / 3000 });
  expect(openJobsOf(told, ['SE', 'DE', 'others'])).toEqual({ all: 0, share: 0 });
  expect(openJobsOf(undefined)).toEqual({ all: undefined, share: 0 });
});
