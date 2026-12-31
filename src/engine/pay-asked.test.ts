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
    ...['Desired salary/yr', 'Expected salary p.a.'],
    'Desired hourly rate or annual salary',
    'What is your desired salary/hourly rate?',
    'What is your desired hourly or salary range?',
    'What salary range are you looking for? OR What hourly rate are you looking for?',
    'What are your base salary expectations in GBP?',
    'Desired salary (£)',
    'Expected pay in pounds',
    'Salary expectations, in GBP or EUR',
    'Do you have a desired salary? If so, please share it.',
    ...['Do you have any salary expectations?', 'Do you have a target pay range?'],
    ...['Do you have salary expectations?', 'Do you have an expected annual salary?'],
    ...['Do you have a preferred salary?', 'Do you have a minimum base salary?'],
    'Do you have any compensation in mind?',
    ...['Do you have any specific salary in mind?', 'Do you have any particular pay in mind?'],
    ...['Could you please confirm your salary expectations?', 'Can you advise your pay range?'],
    ...['Please confirm your salary expectations', 'Please confirm salary expectations'],
    ...['Please confirm desired salary', 'Please confirm expected salary'],
    ...['Please confirm salary requirements', 'Please confirm annual salary expectations'],
    ...['Please confirm base salary expectations', 'Please confirm target salary expectations'],
    'Please confirm minimum salary expectations',
    'Could you please confirm what your salary expectations are?',
    'Salary expectations. We’ll call by 5 p.m. or 6p.m.',
    ...['Salary expectations for the PM role', 'Salary expectations. We call at 5 pm'],
    'What salary have you in mind?',
    ...['Desired salary, do not include a bonus', 'Desired salary. Will not affect the outcome.'],
    'Expected salary, can be a range',
    ...['Salary expectations (40 hours per week)', 'Salary expectations (40 hours/week)'],
    ...['Salary expectations, for 2 days a week', 'Salary expectations for 40 hrs a week'],
    ...['Salary expectations (40h/week)', 'Salary expectations (37.5 h per week)'],
    ...['Desired salary (€ or £)', 'Expected salary in euros or pounds'],
    ...['DESIRED SALARY (ALL IN)', 'TOP TIP: GIVE A RANGE. DESIRED SALARY'],
    'You have rights over what you tell us. Desired salary?',
    ...['Could you share your salary expectations?', 'Can you please provide your salary range?'],
    ...['Would you be able to tell us your desired salary?', 'Are you able to state your range?'],
    ...['Could you let us know your desired salary?', 'Can you give us your desired salary?'],
    ...['Can you include your desired salary?', 'Can you indicate your desired salary?'],
    ...['Can you list your desired salary?', 'Can you specify your desired salary?'],
    'Would you mind sharing your salary expectations?',
    'Are you comfortable telling us your salary expectations?',
    'What is your minimum acceptable salary?',
    'What is the minimum salary you would accept?',
    'What’s your preferred salary? We aim to be fair and will consider your experience.',
    'What is your desired salary, and in what currency?',
    'Desired salary (please say which currency)',
    ...['A salary that’s a real step up: how much?', 'What would you like to have earned or won?'],
    ...[
      'Please mark your desired salary here',
      'Desired salary (marks don’t count here)',
      'Desired salary, Gold level',
      'Desired salary, band L',
    ],
    'What’s your preferred range, in the currency of the role?',
  ])('a year’s in pounds: %s', (label) => {
    expect(takes(label)).toBe(true);
  });

  it.each([
    'Desired hourly rate',
    'What would you like to earn per hour?',
    ...['Expected pay, an hour', 'Expected pay by the hour', 'Expected pay for each hour'],
    ...['Desired rate/hr', 'Desired rate (p/h)', 'Desired per-hour rate', 'Expected salary (£/h)'],
    ...['Expected salary (£ph)', 'Desired pay (£ p.h.)'],
    'Desired day rate',
    'Expected daily pay',
    ...['Expected pay per day', 'Desired rate per working day'],
    ...['Desired rate/day', 'Desired pay per diem'],
    'Expected weekly pay',
    'Expected pay a week',
    ...['Desired pay/week', 'Desired pay/wk', 'Expected pay (p.w.)', 'Expected pay (£ pw)'],
    ...['Expected pay per fortnight', 'Fortnightly pay hoped for', 'Biweekly pay hoped for'],
    'Gross monthly salary expectations',
    'Expected salary per month',
    ...['Expected salary/month', 'Expected salary/mo', 'Expected salary/mth'],
    ...['Expected salary per calendar month', 'Expected salary (pcm)', 'Desired salary (£ p.m.)'],
    'Expected salary (£ pm)',
    'Monthly salary or hourly rate',
    'Hourly salary expectations',
  ])('not a year’s, by another time: %s', (label) => {
    expect(takes(label)).toBe(false);
  });

  it('a month’s or an hour’s, asked by the month or the hour', () => {
    const [monthly, hourly] = [range('GBP', 'month'), range('GBP', 'hour')];
    expect(takes('Gross monthly salary expectations', monthly)).toBe(true);
    const yearly = ['Desired annual salary', 'Yearly pay hoped for', 'Expected salary p.a.'];
    const each = ['Expected salary per annum', 'Expected pay a year', 'Desired pay/yr'];
    for (const label of [...yearly, ...each]) {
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
    ...['Expected pay in zlotys', 'Expected pay (zł)', 'Expected pay in TL'],
    ...['Expected salary (₦)', 'Expected salary in Naira', 'Expected salary (₪)'],
    ...['Expected salary (₩)', 'Expected salary in dirhams', 'Expected salary in pesos'],
    ...['Expected salary in usd', 'Expected salary (Rs)', 'Expected salary (RM)'],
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
    expect(takes('Expected salary (€ or $)', range('USD'))).toBe(true);
    // Three capital letters that aren't money, and a part of a word.
    expect(takes('Desired salary (OTE)')).toBe(true);
    for (const label of ['Desired salary at EUROPA', 'Desired salary (FARM)']) {
      expect(takes(label)).toBe(true);
    }
  });

  it.each([
    ['US dollars', 'USD', 'CAD'],
    ['U.S. dollars', 'USD', 'CAD'],
    ['American dollars', 'USD', 'CAD'],
    ['US$', 'USD', 'CAD'],
    ['US $', 'USD', 'CAD'],
    ['NZ dollars', 'NZD', 'USD'],
    ['Korean won', 'KRW', 'USD'],
    ['reais', 'BRL', 'USD'],
    ['reals', 'BRL', 'USD'],
    ['KSh', 'KES', 'GBP'],
    ['Canadian dollars', 'CAD', 'USD'],
    ['C$', 'CAD', 'USD'],
    ['CA$', 'CAD', 'USD'],
    ['A$', 'AUD', 'USD'],
    ['AU$', 'AUD', 'USD'],
    ['S$', 'SGD', 'USD'],
    ['R$', 'BRL', 'USD'],
    ['Egyptian pounds', 'EGP', 'GBP'],
    ['Mexican pesos', 'MXN', 'PHP'],
    ['Rs', 'INR', 'GBP'],
    ['RMB', 'CNY', 'USD'],
  ])('one country’s own way to say it: %s', (words, currency, other) => {
    expect(takes(`Expected salary (${words})`, range(currency))).toBe(true);
    expect(takes(`Expected salary (${words})`, range(other))).toBe(false);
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
    'Are you comfortable with the salary range for this role?',
    'Would a salary of £50,000 be acceptable?',
    'Can you accept a salary of £50,000?',
    'Will our salary range work for you?',
    'The salary for this role is £50,000 - does that work for you?',
    'The salary for this role is £50,000 — is that all right?',
    ...['The salary is £50,000—is that all right?', 'We pay £50,000 (does this work for you?)'],
    'We pay a salary (£50,000 a year) is that all right?',
    ...['Please confirm that salary suits you', 'Can you confirm acceptance of the salary?'],
    'Please confirm salary range is acceptable',
    ...['Have you reviewed the salary range?', 'Has the salary been shared with you?'],
    ...['Were you happy with the salary?', 'Was the salary range clear?'],
    ...['Could you accept a salary of £50,000?', 'Did you see the salary range?'],
    'Please advise if the salary works for you',
    ...['Are you comfortable with the listed salary?', 'Are you OK with the salary provided?'],
    ...['Can you tell us if the salary works for you?', 'Tell me whether our salary works.'],
    'Could you let us know if the salary range works for you?',
    'Please indicate whether the salary range is acceptable',
    ...['Please say if the salary suits you', 'Please state if the salary suits you'],
    'Please specify if your salary is net or gross',
    ...['Please confirm the salary range works for you', 'Please confirm you accept the salary'],
    ...['Please confirm our salary suits you', 'Our salary is £50,000. Please confirm it suits.'],
    ...['Do you have any worry about the pay?', 'Do you have any issue with the salary?'],
    ...['Do you have questions on pay?', 'Do you have concerns regarding salary?'],
    ...['Do you have any objection to the salary?', 'Do you have concerns around the salary?'],
    ...['Do you have an issue accepting this salary?', 'Do you have flexibility in your salary?'],
    'We pay £50,000 a year and would you take that?',
    'Our range is £50,000 to £60,000. Do you have any concerns about the salary?',
    ...['Currency of your salary expectations', 'Preferred currency', 'Salary currency'],
    'In which currency would you like to be paid?',
  ])('not whether another range suits them, or a currency: %s', (label) => {
    expect(takes(label)).toBe(false);
  });

  it('by what’s said around it, but for what an answer is weighed against', () => {
    const saved = range('GBP');
    expect(takes('Salary expectations', saved, { hint: 'USD, monthly' })).toBe(false);
    expect(takes('Salary expectations', saved, { group: 'Hourly rate' })).toBe(false);
    const hint = 'Why do we ask? Do our pay and your hopes match?';
    expect(takes('Salary expectations', saved, { hint })).toBe(true);
  });
});
