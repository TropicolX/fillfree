import { useEffect, useId, useRef, type ReactNode } from 'react';
import field from './field.module.css';
import styles from './date-field.module.css';

interface PickedProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What's wrong and what to do; it marks the field invalid. */
  error?: string | undefined;
  /** Takes focus when it appears, after the press that opened it. */
  focusOnShow?: boolean;
  /** Out of reach for now, in a field's unavailable look. */
  disabled?: boolean;
  /** As wide as its room, as a text field is, rather than as what it holds. */
  fills?: boolean;
  /** A button beside the input, such as "Save", so an error under them doesn't move it. */
  action?: ReactNode;
}

interface Days {
  /** The earliest date it takes, `YYYY-MM-DD`. */
  min?: string;
  /** The latest date it takes, `YYYY-MM-DD`. */
  max?: string;
}

/** A date: the value is `YYYY-MM-DD`, or empty. */
export const DateField = (props: PickedProps & Days) => <Picked {...props} type="date" />;

/** A time of day: the value is `HH:MM`, on a 24-hour clock however it's shown, or empty. */
export const TimeField = (props: PickedProps) => <Picked {...props} type="time" />;

/**
 * A date or a time, picked with the browser's own control and set out as a text field is (DESIGN.md
 * section 6): label above, 44px, the field's ring, and its error under it with an icon.
 */
function Picked({
  type,
  label,
  value,
  onChange,
  min,
  max,
  error,
  focusOnShow = false,
  disabled = false,
  fills = false,
  action,
}: PickedProps & Days & { type: 'date' | 'time' }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnShow) input.current?.focus();
  }, [focusOnShow]);
  return (
    <div className={field['field']}>
      <label htmlFor={id} className={field['label']}>
        {label}
      </label>
      <div className={styles['row']}>
        <input
          ref={input}
          id={id}
          type={type}
          className={[field['input'], styles['date'], fills && styles['fills']]
            .filter(Boolean)
            .join(' ')}
          value={value}
          disabled={disabled}
          min={min}
          max={max}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        {action}
      </div>
      {error !== undefined && (
        <p id={`${id}-error`} className={`${field['error'] ?? ''} ${styles['message'] ?? ''}`}>
          <svg
            className={field['errorIcon']}
            viewBox="0 0 24 24"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9.5" />
            <path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
          </svg>
          {error}
        </p>
      )}
    </div>
  );
}
