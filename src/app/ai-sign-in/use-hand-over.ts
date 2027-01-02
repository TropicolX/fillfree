import { type RefObject, useEffect, useRef } from 'react';
import type { Standing } from './use-way-in';

/**
 * Keeps the keyboard with a way in as it moves on. What's pressed goes each time, so it goes to
 * what's in its place: "Stop" while it's followed, the way on where it ended, or `otherwise`, what
 * there is once it's over. Not from anywhere else they've gone meanwhile.
 */
export function useHandOver(
  now: Standing | undefined,
  part: RefObject<HTMLElement | null>,
  otherwise: RefObject<HTMLElement | null>,
): void {
  const at = now?.is === 'going' ? now.at : now?.is;
  const was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    was.current = at;
    if (document.activeElement !== document.body) return;
    const all = part.current?.querySelectorAll<HTMLElement>('button, a') ?? [];
    const next = typeof at === 'number' ? all[all.length - 1] : all[0];
    (next ?? otherwise.current)?.focus();
  }, [at, part, otherwise]);
}
