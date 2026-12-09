import {
  Button as AriaButton,
  ComboBox as AriaComboBox,
  Group,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Text,
  type ComboBoxProps as AriaComboBoxProps,
} from 'react-aria-components';
import { FieldMessage } from './Field';
import field from './field.module.css';
import list from './select.module.css';
import styles from './combobox.module.css';
import { LIST_HEIGHT, type Option } from './Select';

export interface ComboBoxProps extends Omit<
  AriaComboBoxProps<Option>,
  'className' | 'style' | 'children'
> {
  label: string;
  options: readonly Option[];
  /** One short line under the field. */
  help?: string;
  /** An error from outside the field: what happened and what to do. It marks the field invalid. */
  error?: string;
  placeholder?: string;
  /** What the list says when nothing matches, when there's more to say than that. */
  empty?: string | undefined;
}

/**
 * One choice from a long list, found by typing (DESIGN.md section 6): the text field, with the
 * select's floating list narrowing as the user types. When nothing matches, it says so, and why
 * when the field knows.
 */
export function ComboBox({
  label,
  options,
  help,
  error,
  placeholder,
  empty,
  ...props
}: ComboBoxProps) {
  return (
    <AriaComboBox
      {...props}
      {...(error === undefined ? {} : { isInvalid: true })}
      defaultItems={options}
      // The list stays open when nothing matches, so it can say so.
      allowsEmptyCollection
      className={field['field']}
    >
      {({ isInvalid }) => (
        <>
          <Label className={field['label']}>{label}</Label>
          {/* The box is the field the user sees: a React Aria Group, so the list takes its width and
              position, and it takes the invalid mark and its border. */}
          <Group
            className={`${field['input']} ${styles['box']}`}
            data-invalid={isInvalid || undefined}
          >
            <Input className={styles['input']} placeholder={placeholder} />
            <AriaButton className={styles['toggle']}>
              <svg
                className={list['chevron']}
                viewBox="0 0 24 24"
                strokeWidth="2.2"
                aria-hidden="true"
              >
                <path d="M6 9.5l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </AriaButton>
          </Group>
          {help !== undefined && !isInvalid && (
            <Text slot="description" className={field['help']}>
              {help}
            </Text>
          )}
          <FieldMessage error={error} />
          <Popover className={list['popover']} placement="bottom start" maxHeight={LIST_HEIGHT}>
            <ListBox
              className={list['list']}
              renderEmptyState={() => (
                <p className={styles['empty']}>{empty ?? 'Nothing matches.'}</p>
              )}
            >
              {(option: Option) => (
                <ListBoxItem id={option.id} className={list['item']} textValue={option.label}>
                  {({ isSelected }) => (
                    <>
                      <span className={list['itemLabel']}>{option.label}</span>
                      {isSelected && (
                        <svg
                          className={list['check']}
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
    </AriaComboBox>
  );
}
