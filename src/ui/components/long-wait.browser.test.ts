import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLongWait } from './long-wait';

/* When a wait is said: once it's gone on long enough to be read (DESIGN 5.4). */

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});

function Save({ waiting }: { waiting: boolean }) {
  return useLongWait(waiting) ? 'Saving…' : 'Save this job';
}
const wait = (waiting: boolean) => {
  flushSync(() => {
    root.render(createElement(Save, { waiting }));
  });
};
const pass = (ms: number) => {
  flushSync(() => {
    vi.advanceTimersByTime(ms);
  });
};
const said = () => host.textContent;

describe('a wait', () => {
  it('is said once it’s gone on 300ms, and not a moment after it’s over', () => {
    wait(true);
    pass(299);
    expect(said()).toBe('Save this job');
    pass(1);
    expect(said()).toBe('Saving…');
    wait(false);
    expect(said()).toBe('Save this job');
  });

  it('is never said where it’s over before then, and starts again with the next', () => {
    wait(true);
    pass(200);
    wait(false);
    pass(200);
    expect(said()).toBe('Save this job');
    wait(true);
    pass(200);
    expect(said()).toBe('Save this job');
    pass(100);
    expect(said()).toBe('Saving…');
  });
});
