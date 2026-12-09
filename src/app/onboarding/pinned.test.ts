import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPinned, whenPinned, type ToolbarApi } from './pinned';

/** A browser's `action` API, pinned or not, with the change event or without it. */
function browser({ pinned = false, event = true }: { pinned?: boolean; event?: boolean } = {}) {
  const state = { pinned };
  const listeners = new Set<(change: { isOnToolbar?: boolean }) => void>();
  const ask = vi.fn(() => Promise.resolve({ isOnToolbar: state.pinned }));
  const api: ToolbarApi = {
    getUserSettings: ask,
    ...(event
      ? {
          onUserSettingsChanged: {
            addListener: (listener) => listeners.add(listener),
            removeListener: (listener) => listeners.delete(listener),
          },
        }
      : {}),
  };
  /** The person pins fillfree, and the browser says so where it has the event. */
  const pin = () => {
    state.pinned = true;
    for (const listener of listeners) listener({ isOnToolbar: true });
  };
  return { api, pin, listeners, ask };
}

describe('whether fillfree is pinned', () => {
  it('asks the browser, and says nothing when it cannot say', async () => {
    expect(await isPinned(browser({ pinned: true }).api)).toBe(true);
    expect(await isPinned(browser().api)).toBe(false);
    expect(await isPinned({})).toBeUndefined();
    expect(await isPinned({ getUserSettings: () => Promise.reject(new Error('no')) })).toBe(
      undefined,
    );
  });
});

describe('the moment fillfree is pinned', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('hears it from the browser at once where it says so, and then stops', async () => {
    const { api, pin, listeners, ask } = browser();
    const onPinned = vi.fn();
    whenPinned(api, onPinned);
    await vi.advanceTimersByTimeAsync(3000);
    expect(onPinned).not.toHaveBeenCalled();

    pin();
    pin();
    expect(onPinned).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
    const asked = ask.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(ask).toHaveBeenCalledTimes(asked);
  });

  it("asks again each second, so a pin is heard where the browser's event doesn't come", async () => {
    for (const event of [false, true]) {
      const { api, ask } = browser({ event });
      const onPinned = vi.fn();
      whenPinned(api, onPinned);
      await vi.advanceTimersByTimeAsync(3000);
      expect(onPinned).not.toHaveBeenCalled();

      // Pinned with no word from the browser: the next ask finds it.
      ask.mockResolvedValue({ isOnToolbar: true });
      await vi.advanceTimersByTimeAsync(1000);
      expect(onPinned).toHaveBeenCalledTimes(1);
      const asked = ask.mock.calls.length;
      await vi.advanceTimersByTimeAsync(5000);
      expect(ask).toHaveBeenCalledTimes(asked);
    }
  });

  it('says so at once when fillfree is pinned already', async () => {
    const onPinned = vi.fn();
    whenPinned(browser({ pinned: true }).api, onPinned);
    await vi.advanceTimersByTimeAsync(0);
    expect(onPinned).toHaveBeenCalledTimes(1);
  });

  it('says nothing once stopped, and nothing where the browser cannot say', async () => {
    const { api, pin } = browser({ event: false });
    const onPinned = vi.fn();
    const stop = whenPinned(api, onPinned);
    stop();
    pin();
    await vi.advanceTimersByTimeAsync(5000);
    expect(onPinned).not.toHaveBeenCalled();

    whenPinned({}, onPinned);
    await vi.advanceTimersByTimeAsync(5000);
    expect(onPinned).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
