import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import styles from './skeleton.module.css';

/**
 * The lines that hold the final layout's place while it loads (DESIGN.md section 6), filling in one
 * after another down the page, as a form does. Screen readers hear `label` once; the lines are
 * hidden from them. Nothing here is aria-busy: a busy region can hold back the very status that
 * says it's loading.
 */
export function Loading({ label, children }: { label: string; children: ReactNode }) {
  const lines = useRef<HTMLDivElement>(null);
  // Each takes its turn by its place in the page, whatever drew it.
  useLayoutEffect(() => {
    const all = lines.current?.querySelectorAll<HTMLElement>('[data-line]') ?? [];
    for (const [turn, line] of all.entries()) line.style.setProperty('--turn', String(turn));
  });
  return (
    <div>
      <VisuallyHidden role="status">{label}</VisuallyHidden>
      <div aria-hidden="true" ref={lines}>
        {children}
      </div>
    </div>
  );
}

/** The same lines where a wait has failed: they've stopped, under the reason (`ErrorState`). */
export function Stopped({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className={styles['stopped']}>
      {children}
    </div>
  );
}

/**
 * One line of text that hasn't arrived, set in the type it stands for, so it takes exactly that
 * line's height. A badge stands for the fit score, and a `shape` for anything else, such as a
 * logo's tile or a button: its size and corners are its class's.
 */
export function Skeleton({
  type = 'body',
  width = 'full',
  shape,
}: {
  type?: 'label' | 'small' | 'body' | 'title' | 'head' | 'lead' | 'badge';
  width?: 'full' | 'long' | 'medium' | 'short';
  shape?: string | undefined;
}) {
  return (
    <span
      className={`${styles['skeleton'] ?? ''} ${shape ?? ''}`.trim()}
      data-line
      {...(shape === undefined ? { 'data-type': type, 'data-width': width } : { 'data-shape': '' })}
    >
      {type === 'badge' && '00'}
      <i />
    </span>
  );
}
