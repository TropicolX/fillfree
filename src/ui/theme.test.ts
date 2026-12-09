import { describe, expect, it } from 'vitest';
import { applyTheme, followTheme, resolveTheme } from './theme';

/** A stand-in for matchMedia('(prefers-color-scheme: dark)') whose answer a test can flip. */
function fakeMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  return {
    matches,
    addEventListener: (_: 'change', listener: () => void) => listeners.add(listener),
    removeEventListener: (_: 'change', listener: () => void) => listeners.delete(listener),
    flip() {
      this.matches = !this.matches;
      for (const listener of listeners) listener();
    },
  };
}

describe('theme', () => {
  it("uses the user's choice, or the system's for 'system'", () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('marks the element tokens.css reads', () => {
    const element = { dataset: {} as DOMStringMap };
    applyTheme(element, 'dark');
    expect(element.dataset['theme']).toBe('dark');
  });

  it("follows the system while the choice is 'system', until told to stop", () => {
    const element = { dataset: {} as DOMStringMap };
    const media = fakeMedia(false);
    const stop = followTheme(element, 'system', media);
    expect(element.dataset['theme']).toBe('light');
    media.flip();
    expect(element.dataset['theme']).toBe('dark');
    stop();
    media.flip();
    expect(element.dataset['theme']).toBe('dark');
  });

  it('ignores the system when the user picked a theme', () => {
    const element = { dataset: {} as DOMStringMap };
    const media = fakeMedia(true);
    followTheme(element, 'light', media);
    media.flip();
    expect(element.dataset['theme']).toBe('light');
  });
});
