import { useEffect, useRef, useState } from 'react';
import { CURRENCY_CODES } from '../../bank/currencies';
import type { SalaryRange } from '../../bank/standing';
import { Button } from '../../ui/components/Button';
import { ComboBox } from '../../ui/components/ComboBox';
import { DateField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import { Segmented } from '../../ui/components/Tabs';
import styles from './answer-once.module.css';

/*
 * The fields an "answer once" choice opens when a press isn't the whole answer (SPEC 4.1, step 5):
 * a date to start from, and a salary range. Each is checked here, so its message is fillfree's,
 * under its field, and saved only with "Save".
 */

/** The date they could start from: today or later. */
export function StartDate({ onSave }: { onSave: (date: string) => void }) {
  const [date, setDate] = useState('');
  const [error, setError] = useState<string>();
  // Today where the person is, as the date control writes it.
  const today = new Date().toLocaleDateString('en-CA');
  return (
    <form
      className={styles['more']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (date === '') setError('Pick the date you could start.');
        // The date control takes years of up to six digits; a date is saved with four.
        else if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
          setError('Check the year: it should have four digits.');
        else if (date < today) setError('Pick today or a later date.');
        else onSave(date);
      }}
    >
      <DateField
        label="Date"
        value={date}
        min={today}
        error={error}
        focusOnShow
        onChange={(value) => {
          setDate(value);
          setError(undefined);
        }}
        action={
          <Button variant="secondary" type="submit">
            Save
          </Button>
        }
      />
    </form>
  );
}

/** Every currency in use, by its name: "Nigerian Naira (NGN)". */
const CURRENCIES = (() => {
  const names = new Intl.DisplayNames(['en'], { type: 'currency' });
  return CURRENCY_CODES.map((code) => ({
    id: code,
    label: `${names.of(code) ?? code} (${code})`,
  }));
})();

const PERIODS = [
  { id: 'year', title: 'Year' },
  { id: 'month', title: 'Month' },
  { id: 'hour', title: 'Hour' },
] as const;
type Period = (typeof PERIODS)[number]['id'];

/**
 * An amount as written: whole, or with its thousands set apart in threes by commas, spaces or
 * apostrophes ("8,000,000", "45 000"), and up to two decimals after a point ("25.50"). Anything
 * else is refused rather than read as something else.
 */
const amountOf = (text: string) => {
  const found = /^(\d{1,3}(?:[,\s'’]\d{3})+|\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (found === null) return undefined;
  const whole = Number((found[1] ?? '').replace(/[,\s'’]/g, ''));
  const decimals = found[2] === undefined ? 0 : Number(found[2].padEnd(2, '0')) / 100;
  return whole < 1e12 ? whole + decimals : undefined;
};

/** A salary range: its currency, the lowest and the highest they'd take, and for what period. */
export function SalaryRangeFields({ onSave }: { onSave: (range: SalaryRange) => void }) {
  const [currency, setCurrency] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [per, setPer] = useState<Period>('year');
  const [errors, setErrors] = useState<{ currency?: string; from?: string; to?: string }>({});
  const form = useRef<HTMLFormElement>(null);
  // The currency takes focus as the fields open, after the press that opened them.
  useEffect(() => {
    form.current?.querySelector('input')?.focus();
  }, []);

  const save = () => {
    const low = amountOf(from);
    const high = amountOf(to);
    const found: typeof errors = {};
    if (currency === null) found.currency = 'Choose the currency.';
    if (low === undefined) found.from = 'Write the lowest, in numbers.';
    if (high === undefined) found.to = 'Write the highest, in numbers.';
    else if (low !== undefined && high < low) found.to = 'Make it at least the lowest.';
    setErrors(found);
    if (currency === null || low === undefined || high === undefined || found.to !== undefined) {
      return;
    }
    onSave({ currency, min: low, max: high, per });
  };

  return (
    <form
      ref={form}
      className={styles['range']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <ComboBox
        label="Currency"
        options={CURRENCIES}
        placeholder="Type to find yours"
        value={currency}
        error={errors.currency}
        onChange={(selected) => {
          setCurrency(typeof selected === 'string' ? selected : null);
          setErrors(({ currency: _, ...rest }) => rest);
        }}
      />
      <div className={styles['amounts']}>
        <Field
          label="From"
          inputMode="numeric"
          value={from}
          error={errors.from}
          onChange={(value) => {
            setFrom(value);
            setErrors(({ from: _, ...rest }) => rest);
          }}
        />
        <Field
          label="To"
          inputMode="numeric"
          value={to}
          error={errors.to}
          onChange={(value) => {
            setTo(value);
            setErrors(({ to: _, ...rest }) => rest);
          }}
        />
      </div>
      <Segmented
        label="Per"
        options={PERIODS}
        value={per}
        onChange={(id) => {
          setPer(id as Period);
        }}
      />
      <div>
        <Button variant="primary" type="submit">
          Save
        </Button>
      </div>
    </form>
  );
}
