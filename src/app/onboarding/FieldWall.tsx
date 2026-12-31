import { type CSSProperties, memo } from 'react';
import { Button } from 'react-aria-components';
import styles from './field-wall.module.css';

/** A field of the wall: what it's for, what goes in it, and how much of that is here, 0 to 1. */
export interface WallField {
  id: string;
  label: string;
  value: string;
  share: number;
  /** Whether it was here already: it fills once it has risen in, one such after another. */
  wasHere?: boolean;
  /** Whether it stays empty for now, its value saying why. */
  isLeft?: boolean;
  /** What pressing it does, and what that's called: for one that's left, once it can be filled. */
  press?: { label: string; onPress: () => void } | undefined;
}

/**
 * A form as wide as the page that fillfree fills in as its things come (DESIGN 7, "Welcome back"):
 * each field's fill moves across it like the logo's, its caret at the end, and what it's filled
 * with is seen as the fill passes. Fields rise in one after another as they're known of.
 */
export const FieldWall = memo(function FieldWall({
  label,
  fields,
}: {
  label: string;
  fields: readonly WallField[];
}) {
  return (
    <ul className={styles['wall']} aria-label={label}>
      {fields.map(
        ({ id, label: name, value, share, wasHere = false, isLeft = false, press }, index) => (
          <li
            key={id}
            className={styles['field']}
            data-left={isLeft || undefined}
            data-here={wasHere || undefined}
            style={{ '--share': share, '--turn': index } as CSSProperties}
          >
            <span className={styles['name']}>{name}</span>{' '}
            <span className={isLeft ? styles['value'] : styles['heard']}>
              {isLeft || share === 1 ? value : 'coming'}
            </span>
            {share > 0 && (
              <span className={styles['fill']} aria-hidden="true">
                <span className={styles['name']}>{name}</span>
                <span className={styles['value']}>{value}</span>
              </span>
            )}
            {press && (
              <Button
                className={styles['press'] ?? ''}
                aria-label={press.label}
                onPress={press.onPress}
              />
            )}
            {share > 0 && <span className={styles['caret']} aria-hidden="true" />}
          </li>
        ),
      )}
    </ul>
  );
});
