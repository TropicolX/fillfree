import { type RefObject, useEffect, useRef } from 'react';

/**
 * Keeps the keyboard with a way in as it moves on. What's pressed goes each time, so it goes to
 * what's in its place: "Stop" while it's followed, what's theirs to do once there's something, the
 * way on where it ended, or `otherwise`, what there is once it's over. Not from anywhere else
 * they've gone meanwhile.
 */
export function useHandOver(
  now: { is: 'going'; at: number; press?: object } | { is: 'ended' } | undefined,
  part: RefObject<HTMLElement | null>,
  otherwise?: RefObject<HTMLElement | null>,
): void {
  const isWaitedOn = now?.is === 'going' && now.press === undefined;
  const at = now?.is === 'going' ? `${String(now.at)}${isWaitedOn ? '' : ', theirs'}` : now?.is;
  const was = useRef(at);
  /** What it was last handed to, which it may be handed on from. */
  const last = useRef<HTMLElement>(undefined);
  useEffect(() => {
    if (was.current === at) return;
    was.current = at;
    const { activeElement, body } = document;
    if (activeElement !== body && activeElement !== last.current) return;
    const all = part.current?.querySelectorAll<HTMLElement>('button, a') ?? [];
    const next = (isWaitedOn ? all[all.length - 1] : all[0]) ?? otherwise?.current ?? undefined;
    last.current = next;
    next?.focus();
  }, [at, isWaitedOn, part, otherwise]);
}
