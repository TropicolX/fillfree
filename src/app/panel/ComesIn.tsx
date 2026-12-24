import { useState, type ComponentProps } from 'react';
import moment from '../../ui/components/moment.module.css';
import styles from './story-card.module.css';

/** Which way they went to a question: on to it, or back. */
export type Way = 'onward' | 'back';

/**
 * A question on the story card as it takes the last one's place (DESIGN 5.4): in from the right as
 * they go on, and from the left as they go back. It moves once, as it comes: a question that stays
 * while others change inside it keeps still, whichever way they go next.
 */
export function ComesIn({
  way,
  ...rest
}: Omit<ComponentProps<'div'>, 'className'> & {
  /** Left out where it comes with something that moves already, or first on the card. */
  way?: Way | undefined;
}) {
  const [came] = useState(way);
  return (
    <div
      {...rest}
      className={`${styles['step'] ?? ''} ${came === undefined ? '' : (moment[came] ?? '')}`.trim()}
    />
  );
}
