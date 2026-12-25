import type { ReactNode } from 'react';
import {
  CheckboxButton,
  CheckboxField,
  Label,
  RadioButton,
  RadioField,
  RadioGroup as AriaRadioGroup,
  SwitchButton,
  SwitchField,
  Text,
  type CheckboxFieldProps,
  type RadioFieldProps,
  type RadioGroupProps as AriaRadioGroupProps,
  type SwitchFieldProps,
} from 'react-aria-components';
import styles from './choice.module.css';

type Plain<T> = Omit<T, 'className' | 'style' | 'children'> & { children: ReactNode };

/**
 * A checkbox's box, for the eye only: filled and checked with the checkbox it's in, or where it's
 * told to (`isSelected`), as in a list whose rows are ticked.
 */
export function ChoiceBox({ isSelected = false }: { isSelected?: boolean }) {
  return (
    <span className={styles['box']} data-ticked={isSelected || undefined} aria-hidden="true">
      <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="3">
        <path
          d="M5 12.5l4.5 4.5L19 7.5"
          pathLength={1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/**
 * A checkbox: the box fills with the done colour and a check when on. Where its words may run to
 * more than a line (`long`), the box stays level with the first; a line under them says more,
 * where that needs saying, as a radio's does.
 */
export function Checkbox({
  children,
  description,
  long = false,
  ...props
}: Plain<CheckboxFieldProps> & { description?: ReactNode; long?: boolean }) {
  return (
    <CheckboxField
      {...props}
      // The `field` class only where a line goes under it; without one, the default layout.
      {...(description === undefined ? {} : { className: styles['field'] })}
    >
      <CheckboxButton className={`${styles['choice'] ?? ''} ${long ? (styles['long'] ?? '') : ''}`}>
        <ChoiceBox />
        {children}
      </CheckboxButton>
      {description !== undefined && (
        <Text slot="description" className={styles['description']}>
          {description}
        </Text>
      )}
    </CheckboxField>
  );
}

/** A group of radios under one label; arrow keys move between them. */
export function RadioGroup({
  label,
  children,
  ...props
}: Plain<AriaRadioGroupProps> & { label: string }) {
  return (
    <AriaRadioGroup {...props} className={styles['group']}>
      <Label className={styles['groupLabel']}>{label}</Label>
      {children}
    </AriaRadioGroup>
  );
}

/** A radio, with what choosing it means on a line under its words where that needs saying. */
export function Radio({
  children,
  description,
  ...props
}: Plain<RadioFieldProps> & { description?: ReactNode }) {
  return (
    <RadioField {...props} className={styles['field']}>
      <RadioButton className={styles['choice']}>
        <span className={styles['dot']} aria-hidden="true" />
        {children}
      </RadioButton>
      {description !== undefined && (
        <Text slot="description" className={styles['description']}>
          {description}
        </Text>
      )}
    </RadioField>
  );
}

/**
 * A switch for a setting that takes effect at once, with what turning it on means on a line under
 * its words where that needs saying, as a radio has.
 */
export function Switch({
  children,
  description,
  ...props
}: Plain<SwitchFieldProps> & { description?: ReactNode }) {
  return (
    <SwitchField {...props} className={styles['field']}>
      <SwitchButton className={styles['choice']}>
        <span className={styles['track']} aria-hidden="true">
          <span className={styles['thumb']} />
        </span>
        {children}
      </SwitchButton>
      {description !== undefined && (
        <Text
          slot="description"
          className={[styles['description'], styles['besideSwitch']].join(' ')}
        >
          {description}
        </Text>
      )}
    </SwitchField>
  );
}
