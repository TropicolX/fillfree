import { describe, expect, it } from 'vitest';
import type { SalaryRange } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { takesRange } from './pay-asked';

const field = (label: string, more: Partial<Field> = {}): Field => ({
  ...{ id: 'e1', kind: 'text', label, group: '', hint: '', value: '', options: [] },
  ...{ required: false, locked: false, limits: {} },
  ...more,
});
const range = (currency: string, per: SalaryRange['per'] = 'year'): SalaryRange => ({
  ...{ currency, min: 1, max: 2, per },
});
const takes = (label: string, saved = range('GBP'), more: Partial<Field> = {}) =>
  takesRange(field(label, more), saved);

describe('whether a saved range answers a question on the pay they’d like', () => {
  it.each([
    'What are your salary expectations?',
    'Desired annual salary',
    'Yearly salary expectations',
    'Desired salary per year',
    'What do you hope to earn a year?',
    'Expected salary (per annum)',
    'Desired salary/yr',
    'Desired hourly rate or annual salary',
    'What is your desired salary/hourly rate?',
    'What is your desired hourly or salary range?',
    'What salary range are you looking for? OR What hourly rate are you looking for?',
    'What are your base salary expectations in GBP?',
    'Desired salary (£)',
    'Expected pay in pounds',
    'Salary expectations, in GBP or EUR',
    'Do you have a desired salary? If so, please share it.',
    'What’s your preferred range, in the currency of the role?',
  ])('a year’s in pounds: %s', (label) => {
    expect(takes(label)).toBe(true);
  });

  it.each([
    'Desired hourly rate',
    'What would you like to earn per hour?',
    'Expected pay, an hour',
    'Desired rate/hr',
    'Desired day rate',
    'Expected daily pay',
    'Expected pay per day',
    'Desired rate/day',
    'Expected weekly pay',
    'Expected pay a week',
    'Desired pay/week',
    'Gross monthly salary expectations',
    'Expected salary per month',
    'Expected salary/month',
    'Monthly salary or hourly rate',
    'Hourly salary expectations',
  ])('not a year’s, by another time: %s', (label) => {
    expect(takes(label)).toBe(false);
  });

  it('a month’s or an hour’s, asked by the month or the hour', () => {
    const [monthly, hourly] = [range('GBP', 'month'), range('GBP', 'hour')];
    expect(takes('Gross monthly salary expectations', monthly)).toBe(true);
    const yearly = ['Desired annual salary', 'Yearly pay hoped for', 'Expected salary per annum'];
    for (const label of [...yearly, 'Expected pay a year', 'Desired pay/yr']) {
      expect(takes(label, monthly)).toBe(false);
    }
    expect(takes('Desired salary or hourly rate', monthly)).toBe(true);
    expect(takes('Desired hourly rate', hourly)).toBe(true);
    expect(takes('Desired annual salary', hourly)).toBe(false);
    expect(takes('Desired salary', hourly)).toBe(true);
  });

  it.each([
    ...['Salary expectations in EUR', 'Salary expectations (€)', 'Expected salary in euros'],
    ...['Desired salary ($)', 'Expected salary, in US dollars', 'Expected salary (USD)'],
    ...['Expected CTC in rupees', 'Expected pay in Swiss francs', 'Expected pay in rand'],
    ...['Expected pay in yen', 'Expected pay in kronor', 'Expected pay in lei'],
    ...['Expected pay in złoty', 'Expected pay in TL'],
  ])('not pounds, in another currency: %s', (label) => {
    expect(takes(label)).toBe(false);
  });

  it.each([
    ...[
      ['euros', 'EUR'],
      ['rupees', 'INR'],
      ['yen', 'JPY'],
      ['francs', 'CHF'],
      ['rand', 'ZAR'],
    ],
    ...[
      ['kronor', 'SEK'],
      ['lei', 'RON'],
      ['lira', 'TRY'],
      ['zloty', 'PLN'],
    ],
  ])('in the currency it’s in, by its name: %s', (name, currency) => {
    expect(takes(`Expected pay in ${name}`, range(currency))).toBe(true);
  });

  it('by a sign more than one currency has, unless the code beside it says which', () => {
    for (const currency of ['USD', 'CAD', 'AUD']) {
      expect(takes('Desired salary ($)', range(currency))).toBe(true);
    }
    expect(takes('Desired salary: $90,000 CAD', range('CAD'))).toBe(true);
    expect(takes('Desired salary: $90,000 CAD', range('USD'))).toBe(false);
    // Three capital letters that aren't money.
    expect(takes('Desired salary (OTE)')).toBe(true);
  });

  it.each([
    'Does the salary range of £50,000 to £60,000 align with your expectations?',
    'Is this in line with what you’d like to be paid?',
    'Please confirm if the salary range matches your expectations',
    'What’s your desired salary, and does it fall within the posted range?',
    'Does our salary fall in the range you’d like?',
    'Does this pay fit what you’d like to earn?',
    'Does our salary meet your expectations?',
    'Is a salary of £50,000 acceptable?',
    'Currency of your salary expectations',
    'In which currency would you like to be paid?',
  ])('not whether another range suits them, or a currency: %s', (label) => {
    expect(takes(label)).toBe(false);
  });

  it('by what’s said around it, but for what an answer is weighed against', () => {
    const saved = range('GBP');
    expect(takes('Salary expectations', saved, { hint: 'USD, monthly' })).toBe(false);
    expect(takes('Salary expectations', saved, { group: 'Hourly rate' })).toBe(false);
    const hint = 'We ask to see whether our pay and your hopes are aligned.';
    expect(takes('Salary expectations', saved, { hint })).toBe(true);
  });
});
