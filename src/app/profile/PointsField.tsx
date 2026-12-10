import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TextArea, TextField } from 'react-aria-components';
import { Button } from '../../ui/components/Button';
import field from '../../ui/components/field.module.css';
import { grow } from '../../ui/grow';
import { pointsIn, pointsText } from './fix-profile';
import styles from './profile-panel.module.css';

/** A point in the editor, with a key of its own, so focus and its words stay with it as others go. */
interface Point {
  key: string;
  text: string;
}

const pointOf = (text: string): Point => ({ key: crypto.randomUUID(), text });

/** Where focus goes once a point is removed and none is left: "Add a bullet". */
const ADD = 'add';

/**
 * A role's, degree's or project's points in its editor (every value on "check your
 * profile" can be changed): each in a box as tall as it is, with "Remove", then "Add a bullet" for
 * one fillfree missed. A point is one line, so Enter keeps the edit, as it does in the editor's other fields.
 * Removing one moves focus to the point after it, else the one before, else "Add a bullet", as
 * removing a skill does.
 */
export function PointsField({
  label,
  value,
  max,
  maxItems = Infinity,
  onChange,
}: {
  label: string;
  /** The points as the fix holds them (`pointsText`): read once, as the editor opens. */
  value: string;
  /** The most characters a point holds. */
  max: number;
  maxItems?: number;
  onChange: (value: string) => void;
}) {
  const [points, setPoints] = useState(() => pointsIn(value).map(pointOf));
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  // A point's key, or "Add a bullet", to take focus once the points are drawn again.
  const focusAfter = useRef<string>(undefined);
  const change = (next: Point[], focus?: string) => {
    focusAfter.current = focus;
    setPoints(next);
    onChange(pointsText(next.map(({ text }) => text)));
  };
  // Each box as tall as its point as the editor opens, and again as a window's width wraps it anew.
  useLayoutEffect(() => {
    const refit = () => {
      for (const box of group.current?.querySelectorAll('textarea') ?? []) grow(box);
    };
    refit();
    window.addEventListener('resize', refit);
    return () => {
      window.removeEventListener('resize', refit);
    };
  }, []);
  useEffect(() => {
    const key = focusAfter.current;
    if (key === undefined) return;
    focusAfter.current = undefined;
    const box = group.current?.querySelector<HTMLElement>(`[data-point="${CSS.escape(key)}"]`);
    (key === ADD ? add.current : box)?.focus();
  }, [points]);
  return (
    <div ref={group} role="group" aria-labelledby={id} className={styles['points']}>
      <span id={id} className={field['label']}>
        {label}
      </span>
      {points.length > 0 && (
        <div className={styles['pointList']}>
          {points.map(({ key, text }, index) => (
            <div key={key} className={styles['point']}>
              <TextField
                aria-label={`Bullet ${String(index + 1)}`}
                value={text}
                maxLength={max}
                // As in the editor's other fields: its check, not the browser's, says what's wrong.
                validationBehavior="aria"
                className={field['field']}
                onChange={(written) => {
                  change(points.map((each) => (each.key === key ? { key, text: written } : each)));
                }}
              >
                <TextArea
                  rows={1}
                  data-point={key}
                  className={`${field['input'] ?? ''} ${styles['pointText'] ?? ''}`}
                  onInput={(event) => {
                    grow(event.currentTarget);
                  }}
                  onKeyDown={(event) => {
                    // Enter that ends a word being composed, as Japanese is typed, stays the IME's.
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    if (!event.shiftKey) event.currentTarget.form?.requestSubmit();
                  }}
                />
              </TextField>
              <Button
                variant="link"
                aria-label={`Remove bullet ${String(index + 1)}`}
                onPress={() => {
                  const next = points.filter((each) => each.key !== key);
                  change(next, (next[index] ?? next[index - 1])?.key ?? ADD);
                }}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
      {points.length < maxItems && (
        <div>
          <Button
            variant="link"
            ref={add}
            onPress={() => {
              const point = pointOf('');
              change([...points, point], point.key);
            }}
          >
            Add a bullet
          </Button>
        </div>
      )}
    </div>
  );
}
