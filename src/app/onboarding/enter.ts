import { useEffect } from 'react';

/**
 * Things that already do something with Enter, so it isn't taken from them, and anything inside a
 * menu, list box or dialog: those can hold focus themselves, as a menu opened with the pointer
 * does, and Enter there must never leave the step behind them.
 */
const HANDLES_ENTER =
  'a, button, input, textarea, select, [contenteditable], [role="button"], [role="link"], [role="option"], [role="menuitem"], [role="radio"], [role="checkbox"], [role="switch"], [role="combobox"], [role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]';

interface KeyPress {
  key: string;
  defaultPrevented: boolean;
  isComposing: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  target: EventTarget | null;
}

/**
 * Whether a key press continues the step: a plain Enter, while the step can go on (`enabled`), with
 * focus on nothing that already works Enter (a button, a field, a choice).
 */
export function continuesOn(press: KeyPress, enabled: boolean): boolean {
  if (!enabled || press.key !== 'Enter' || press.defaultPrevented || press.isComposing)
    return false;
  if (press.altKey || press.ctrlKey || press.metaKey || press.shiftKey) return false;
  const target = press.target as { closest?: (selector: string) => unknown } | null;
  return !target?.closest?.(HANDLES_ENTER);
}

/**
 * Enter continues an onboarding step (SPEC 4.1), from wherever focus is on the page, unless it's on
 * something Enter already works, or the step can't go on yet (`enabled`, such as mid-restore).
 */
export function useEnterToContinue(onContinue: () => void, enabled = true): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!continuesOn(event, enabled)) return;
      event.preventDefault();
      onContinue();
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  }, [onContinue, enabled]);
}
