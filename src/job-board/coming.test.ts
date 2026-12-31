import { expect, it, onTestFinished, vi } from 'vitest';
import { type BoardComing, comingNow, comingTeller } from './coming';

/* How far the job board's files have come, told from the background to a page. */

it('is told to a page that listens, no oftener than ten times a second, and always at its end', async () => {
  let at = 0;
  const { tell, close } = comingTeller(() => at);
  const page = comingNow();
  onTestFinished(() => {
    close();
    page.close();
  });
  expect(page.value()).toBeUndefined();
  const heard: (BoardComing | undefined)[] = [];
  const leave = page.subscribe(() => heard.push(page.value()));

  const told = [
    [0, 0],
    [99, 0.1],
    [100, 0.2],
    [150, 0.3],
    [160, 1],
  ] as const;
  for (const [now, share] of told) {
    at = now;
    tell({ jobs: 9, share });
  }
  await vi.waitFor(() => {
    expect(heard.map((one) => one?.share)).toEqual([0, 0.2, 1]);
  });
  expect(page.value()).toEqual({ jobs: 9, share: 1 });

  // One that's left isn't told, though the last is still there to read.
  leave();
  at = 1000;
  tell({ jobs: 10, share: 0 });
  await vi.waitFor(() => {
    expect(page.value()).toEqual({ jobs: 10, share: 0 });
  });
  expect(heard).toHaveLength(3);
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
  other.postMessage({ jobs: 'nine', share: 4 });
  tell({ jobs: 9, share: 1 });
  await vi.waitFor(() => {
    expect(page.value()).toEqual({ jobs: 9, share: 1 });
  });
  expect(heard).toBe(1);
});
