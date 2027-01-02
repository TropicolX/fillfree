import { useRef, type ReactNode } from 'react';
import {
  FieldError,
  Input,
  Label,
  Text,
  TextArea,
  TextField,
  type TextFieldProps,
} from 'react-aria-components';
import { grow, useGrow } from '../grow';
import { LandsOver, type Landing } from './DraftLanding';
import { Strokes } from './Strokes';
import { LineBox } from './LineBox';
import styles from './field.module.css';

export interface FieldProps extends Omit<TextFieldProps, 'className' | 'style' | 'children'> {
  /** Its name above it. Left out only where words elsewhere name it, given as `aria-labelledby`. */
  label?: string;
  /** One short line under the field: what it's for, or the format it wants. */
  help?: string;
  /**
   * An error from outside the field, such as a check fillfree ran: what happened and what to do. It
   * marks the field invalid. React Aria's own validation (isRequired, validate, a form's server
   * errors) still works without it, and shows its message in the same place.
   */
  error?: string;
  placeholder?: string;
  /** A text area for longer answers. */
  multiline?: boolean;
  /**
   * For a line of the person's own words, such as a next step: one line that grows as they wrap,
   * where an input would run them out of sight. A name, an address or a number is an input's.
   */
  grows?: boolean;
  /**
   * A mark at the start of the box, such as the search's magnifier, for the eye only: what's typed
   * starts after it.
   */
  start?: ReactNode;
  /**
   * A control in the end of the box, such as "Say it"'s microphone: what's typed stops short of it.
   * Nothing there where it's left out, or empty.
   */
  end?: ReactNode;
  /**
   * Where a text area's words can be a draft just written, its landing (`useDraftLanding`): it's
   * written in over the box. Given or left out for good, as the box is drawn anew where it changes.
   */
  landing?: Landing;
  /** Whether a draft is on its way into the box, with nothing in it: with `landing`. */
  awaits?: boolean;
  /**
   * It finds in the list under it (`Autocomplete`), whose options the arrow keys move through from
   * here: to a screen reader, the two are one control.
   */
  finds?: boolean;
  /** A button beside the box, such as "Add", so an error under them doesn't move it. */
  action?: ReactNode;
}

/** A labelled text field with its help or error (DESIGN.md section 6). */
export function Field({
  label,
  help,
  error,
  placeholder,
  multiline,
  grows,
  start,
  end,
  landing,
  awaits = false,
  finds = false,
  action,
  ...props
}: FieldProps) {
  const look = [styles['input'], multiline && styles['textarea'], grows && styles['grows']]
    .filter(Boolean)
    .join(' ');
  // A text area is as tall as what's in it, set from outside or typed, so all of it shows.
  const area = useRef<HTMLTextAreaElement>(null);
  const words = props.value ?? props.defaultValue ?? '';
  useGrow(area, multiline === true ? words : undefined);
  const box = multiline ? (
    <TextArea
      ref={area}
      className={`${look} ${landing?.under ?? ''}`.trim()}
      placeholder={placeholder}
      onInput={(event) => {
        grow(event.currentTarget);
      }}
    />
  ) : grows ? (
    <LineBox box={area} words={words} className={look} placeholder={placeholder} />
  ) : (
    <Input
      className={look}
      placeholder={placeholder}
      {...(finds && { role: 'combobox', 'aria-expanded': true })}
    />
  );
  const over = landing !== undefined && (
    <>
      <LandsOver landing={landing} box={area} words={words} look={look} />
      <Strokes awaits={awaits} landing={landing} look={look} />
    </>
  );
  return (
    // Only an error from outside sets isInvalid: a false here would switch React Aria's own
    // validation off. Said the way a screen reader hears, and not to the browser, which would hold
    // back a form with an invalid field in it: what was refused can be sent again as it is.
    <TextField
      {...props}
      {...(error === undefined ? {} : { isInvalid: true, validationBehavior: 'aria' })}
      className={styles['field']}
    >
      {({ isInvalid }) => (
        <>
          {label !== undefined && <Label className={styles['label']}>{label}</Label>}
          {action === undefined ? (
            boxed(box, start, end, over)
          ) : (
            <div className={styles['withAction']}>
              {boxed(box, start, end, over)}
              {action}
            </div>
          )}
          {help !== undefined && !isInvalid && (
            <Text slot="description" className={styles['help']}>
              {help}
            </Text>
          )}
          <FieldMessage error={error} />
        </>
      )}
    </TextField>
  );
}

/**
 * The box, with its mark at its start and its control in its end, where it has them, and what's
 * drawn over it (`false` where nothing ever is).
 */
function boxed(box: ReactNode, start: ReactNode, end: ReactNode, over: ReactNode) {
  const marked = start !== undefined && start !== null;
  const ended = end !== undefined && end !== null;
  if (!marked && !ended && over === false) return box;
  return (
    <div className={styles['boxed']} data-start={marked || undefined} data-end={ended || undefined}>
      {marked && (
        <span className={styles['start']} aria-hidden="true">
          {start}
        </span>
      )}
      {box}
      {end}
      {over}
    </div>
  );
}

/**
 * A field's error, with an icon so colour isn't the only sign: one from outside the field, or
 * React Aria's own validation message. Any field of fillfree's (text, select, combo box) uses it.
 */
export function FieldMessage({ error }: { error: string | undefined }) {
  return (
    <FieldError className={styles['error']}>
      {({ validationErrors }) => (
        <>
          <svg
            className={styles['errorIcon']}
            viewBox="0 0 24 24"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9.5" />
            <path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
          </svg>
          {error ?? validationErrors.join(' ')}
        </>
      )}
    </FieldError>
  );
}
