import type { ComponentProps, ReactNode } from 'react';
import { STRONG_FIT } from '../../jobs/fit/fit';
import { FitScore } from '../../ui/components/Progress';
import type { EmptyState } from '../../ui/components/States';
import type { FitHere } from './fit-here';
import styles from './job-headline.module.css';

/** The longest title set at the headline's size: a longer one is a size down. */
const MOST_AT_FULL = 24;

/** What the panel's head card shows in a state. */
export type HeadCard = ComponentProps<typeof EmptyState>;

/**
 * A job as the head card's headline (DESIGN 7, "A job on LinkedIn gets the head card, and keeps
 * it"): its title, what's known of it under that, and its fit score at their right. While its fit is
 * worked out (undefined) the score's room is kept, so the title doesn't wrap again as it comes;
 * with none to show (null) there's no room to keep.
 */
export function jobHeadline(
  title: string,
  lines: ReactNode,
  fit: FitHere | null | undefined,
): Pick<HeadCard, 'title' | 'children' | 'aside'> {
  return {
    title: title.length > MOST_AT_FULL ? <span className={styles['long']}>{title}</span> : title,
    children: lines,
    ...(fit !== null && {
      aside:
        fit === undefined ? (
          <span className={styles['room']} />
        ) : (
          <FitScore score={fit.score} strong={fit.score >= STRONG_FIT} size="head" />
        ),
    }),
  };
}
