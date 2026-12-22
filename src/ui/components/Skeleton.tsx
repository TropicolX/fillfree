import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import styles from './skeleton.module.css';

/**
 * Still shapes that hold the final layout's place while it loads (DESIGN.md section 6). Screen
 * readers hear `label` once; the shapes themselves are hidden from them. Nothing here is
 * aria-busy: a busy region can hold back the very status that says it's loading.
 */
export function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <VisuallyHidden role="status">{label}</VisuallyHidden>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/**
 * One line of text that hasn't arrived, set in the type it stands for, so it takes exactly that
 * line's height. A badge stands for the fit score.
 */
export function Skeleton({
  type = 'body',
  width = 'full',
}: {
  type?: 'label' | 'small' | 'body' | 'title' | 'head' | 'lead' | 'badge';
  width?: 'full' | 'long' | 'medium' | 'short';
}) {
  return (
    <span className={styles['skeleton']} data-type={type} data-width={width}>
      {type === 'badge' && '00'}
    </span>
  );
}
