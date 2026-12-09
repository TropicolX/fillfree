import {
  Button as AriaButton,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  Text,
  type SelectProps as AriaSelectProps,
} from 'react-aria-components';
import { FieldMessage } from './Field';
import field from './field.module.css';
import styles from './select.module.css';

/**
 * About seven options, then the list scrolls (DESIGN.md section 6). React Aria sets the popover's
 * height inline, so the cap goes to it as a prop; CSS can't override an inline style.
 */
export const LIST_HEIGHT = 320;

export interface Option {
  id: string;
  label: string;
}

export interface SelectProps extends Omit<
  AriaSelectProps<Option>,
  'className' | 'style' | 'children' | 'placeholder'
> {
  /** Its name above it. Left out only where words elsewhere name it, given as `aria-labelledby`. */
  label?: string;
  options: readonly Option[];
  /** One short line under the field. */
  help?: string;
  /** An error from outside the field: what happened and what to do. It marks the field invalid. */
  error?: string;
  /** Shown until something is chosen. */
  placeholder?: string;
}

/**
 * One choice from a list (DESIGN.md section 6): the text field's look with a chevron, opening the
 * floating list at the field's width. The chosen option is bold, with a check.
 */
export function Select({
  label,
  options,
  help,
  error,
  placeholder = 'Choose one',
  ...props
}: SelectProps) {
  return (
    <AriaSelect
      {...props}
      {...(error === undefined ? {} : { isInvalid: true })}
      placeholder={placeholder}
      className={field['field']}
    >
      {({ isInvalid }) => (
        <>
          {label !== undefined && <Label className={field['label']}>{label}</Label>}
          {/* React Aria marks only the root invalid; the trigger takes it too, so the field's own
              invalid border applies, as on a text field. */}
          <AriaButton
            className={`${field['input']} ${styles['trigger']}`}
            data-invalid={isInvalid || undefined}
          >
            <SelectValue className={styles['value']} />
            <svg
              className={styles['chevron']}
              viewBox="0 0 24 24"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path d="M6 9.5l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </AriaButton>
          {help !== undefined && !isInvalid && (
            <Text slot="description" className={field['help']}>
              {help}
            </Text>
          )}
          <FieldMessage error={error} />
          <Popover className={styles['popover']} placement="bottom start" maxHeight={LIST_HEIGHT}>
            <ListBox className={styles['list']} items={options}>
              {(option) => (
                <ListBoxItem id={option.id} className={styles['item']} textValue={option.label}>
                  {({ isSelected }) => (
                    <>
                      <span className={styles['itemLabel']}>{option.label}</span>
                      {isSelected && (
                        <svg
                          className={styles['check']}
                          viewBox="0 0 24 24"
                          strokeWidth="2.5"
                          aria-hidden="true"
                        >
                          <path
                            d="M5 12.5l4.5 4.5L19 7.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </>
                  )}
                </ListBoxItem>
              )}
            </ListBox>
          </Popover>
        </>
      )}
    </AriaSelect>
  );
}
