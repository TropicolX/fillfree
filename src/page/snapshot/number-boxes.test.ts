import { describe, expect, it } from 'vitest';
import { keptOnlyANumber } from './number-boxes';

describe('a number a page kept of what was put in its box', () => {
  it.each([
    ['£45,000 to £55,000 a year', '4,500,055,000'],
    ['£45,000 to £55,000 a year', '4500055000'],
    ['£45,000 to £55,000 a year', '45,000'],
    ['£45,000 to £55,000 a year', '4.500.055.000'],
    ['£45,000 to £55,000 a year', '4’500’055’000'],
    ['£45,000 to £55,000 a year', '4 500 055 000'],
    ['45,000 - 55,000', '4500055000'],
    ['£45 – £55', '4555'],
    ['45.000 - 55.000', '4500055000'],
    // Its last figures gone, a phone's isn't the one given.
    ['+47 22.00.00.00', '47220000'],
    ['€25.50 – €30', '25.5'],
    ['3 to 5 years', '35'],
    ['2 months', '2'],
    ['around 45k', '45'],
    ['£25.50', '2550'],
    ['25.50', '2550'],
    ['$25.5', '255'],
    ['45.000', '45'],
    ['1.5', '15'],
    ['£1,045,000.50', '104500050'],
  ])('isn’t what was said: %s as %s', (given, kept) => {
    expect(keptOnlyANumber(given, kept)).toBe(true);
  });

  it.each([
    ['£45,000', '45,000'],
    ['£45,000', '45000'],
    ['$ 45,000', '45 000'],
    ['45,000 €', '€45.000'],
    ['45.000', '45’000'],
    ['£25.50', '25.5'],
    ['25,50 €', '25.50'],
    ['45000', '45,000'],
    ['2', '2'],
    ['0', '0'],
  ])('is the same amount, written its own way: %s as %s', (given, kept) => {
    expect(keptOnlyANumber(given, kept)).toBe(false);
  });

  it.each([
    // A phone's own shape, with its code or without, and figures in a row that aren't an amount.
    ['+47 22 00 00 00', '4722000000'],
    ['022 000 0000', '0220000000'],
    ['(022) 000-0000', '0220000000'],
    ['(022) 000.0000', '0220000000'],
    ['+47 22.00.00.00', '4722000000'],
    ['022.000.0000', '0220000000'],
    ['022.00.00', '0220000'],
    ['02.20.00.00.00', '0220000000'],
    ['2031-03-10', '20310310'],
    // Not a number: a date read from words, words cut or changed, and nothing at all.
    ['3 March 2031', '03/03/2031'],
    ['3 March 2031', '03.03.2031'],
    ['Pier 1, Ystad', 'PIER 1, YSTAD'],
    ['In two weeks', ''],
  ])('isn’t what it is where it only wrote it another way: %s as %s', (given, kept) => {
    expect(keptOnlyANumber(given, kept)).toBe(false);
  });
});
