import { describe, expect, it } from 'vitest';
import { continuesOn } from './enter';

/** A key press, Enter on the page's body unless a test says otherwise. */
const press = (overrides: Partial<Parameters<typeof continuesOn>[0]> = {}) => ({
  key: 'Enter',
  defaultPrevented: false,
  isComposing: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  target: { closest: () => null } as unknown as EventTarget,
  ...overrides,
});

describe('Enter continues a step', () => {
  it('continues on a plain Enter, with focus on the page or the heading', () => {
    expect(continuesOn(press(), true)).toBe(true);
    expect(continuesOn(press({ target: null }), true)).toBe(true);
  });

  it("doesn't while the step can't go on, such as while a backup is restoring", () => {
    expect(continuesOn(press(), false)).toBe(false);
  });

  it('leaves Enter to whatever already works it, and to other keys and shortcuts', () => {
    const onButton = { closest: () => ({}) } as unknown as EventTarget;
    expect(continuesOn(press({ target: onButton }), true)).toBe(false);
    expect(continuesOn(press({ key: 'Escape' }), true)).toBe(false);
    expect(continuesOn(press({ metaKey: true }), true)).toBe(false);
    expect(continuesOn(press({ isComposing: true }), true)).toBe(false);
    expect(continuesOn(press({ defaultPrevented: true }), true)).toBe(false);
  });
});
