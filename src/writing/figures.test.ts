import { describe, expect, it } from 'vitest';
import { figuresOfSums, madeGeneral } from './figures';

/* Sums of money said by how big they are (SPEC 4.14): a made-up deckhand's savings and budgets. */

describe('a sum of money in their words', () => {
  it('is said by how big it is, and shares and counts stay as they are', () => {
    expect(madeGeneral('We saved £240k on fuel, cut delays by 30% and trained 4 people.')).toBe(
      'We saved [a sum in the hundreds of thousands of pounds] on fuel, cut delays by 30% and ' +
        'trained 4 people.',
    );
  });

  it('is found however it’s written: a sign, a code, a word after, or in words', () => {
    for (const [said, general] of [
      ['a $3m budget', 'a [a sum in the millions of dollars] budget'],
      ['USD 2,500 a month', '[a sum in the thousands of dollars] a month'],
      ['3,000 dollars', '[a sum in the thousands of dollars]'],
      ['₦500,000 in fares', '[a sum in the hundreds of thousands of naira] in fares'],
      ['a million pounds', '[a sum in the millions of pounds]'],
      ['30 thousand pounds', '[a sum in the tens of thousands of pounds]'],
      ['€1.5bn of cargo', '[a sum in the billions of euros] of cargo'],
      ['a £40 refund', 'a [a sum under a hundred pounds] refund'],
      ['C$12,000', '[a sum in the tens of thousands of Canadian dollars]'],
      ['$0.5m', '[a sum in the hundreds of thousands of dollars]'],
      // Thousands grouped by dots, as much of Europe writes them.
      ['€1.234.567', '[a sum in the millions of euros]'],
      ['€2.500', '[a sum in the thousands of euros]'],
      ['₦500.000', '[a sum in the hundreds of thousands of naira]'],
      ['12,000 CAD', '[a sum in the tens of thousands of Canadian dollars]'],
      ['c$12,000', '[a sum in the tens of thousands of Canadian dollars]'],
      // One that can't be valued still never goes as written.
      ['£1.2.3', '[a sum of money]'],
      // A range is one sum, sized by its larger end.
      ['a £40-50k budget', 'a [a sum in the tens of thousands of pounds] budget'],
      ['$5–10m', '[a sum in the tens of millions of dollars]'],
      ['between £200k and 300k', 'between [a sum in the hundreds of thousands of pounds]'],
      ['£5k to £10k', '[a sum in the tens of thousands of pounds]'],
      ['40 to 50 thousand pounds', '[a sum in the tens of thousands of pounds]'],
      // Joined by "and" with a count, it's a sum and a count.
      ['£200k and 3 people', '[a sum in the hundreds of thousands of pounds] and 3 people'],
      // Nor is a dash used as an aside, where a tight one is a range.
      [
        'We saved £240k — 12 people kept their jobs.',
        'We saved [a sum in the hundreds of thousands of pounds] — 12 people kept their jobs.',
      ],
      ['£240k - 12 people', '[a sum in the hundreds of thousands of pounds] - 12 people'],
      ['£40–50', '[a sum under a hundred pounds]'],
      ['£40 – 50k', '[a sum in the tens of thousands of pounds]'],
      // A sign, code or name on either side, and thousands grouped any way.
      ['1.234.567 €', '[a sum in the millions of euros]'],
      ['2.500 €', '[a sum in the thousands of euros]'],
      ['50,000 rupees', '[a sum in the tens of thousands of rupees]'],
      ['€5 000', '[a sum in the thousands of euros]'],
      ['5 000 €', '[a sum in the thousands of euros]'],
      ['5\u202f000 €', '[a sum in the thousands of euros]'],
      ["CHF 12'000", '[a sum in the tens of thousands of Swiss francs]'],
      ['¥1,000,000', '[a sum in the millions of yen]'],
      ['INR 50,000', '[a sum in the tens of thousands of rupees]'],
      ['R$ 3.000', '[a sum in the thousands of reais]'],
      ['two million dollars', '[a sum in the millions of dollars]'],
      ['ten thousand pounds', '[a sum in the tens of thousands of pounds]'],
      ['2.000–3.000 €', '[a sum in the thousands of euros]'],
      // A year or count before a signed sum is its own number.
      [
        'In 2023 £240k was saved on fuel.',
        'In 2023 [a sum in the hundreds of thousands of pounds] was saved on fuel.',
      ],
      ['By 2024 $3m a year', 'By 2024 [a sum in the millions of dollars] a year'],
      ['Raised 2 £5k grants', 'Raised 2 [a sum in the thousands of pounds] grants'],
      ['In 2023 GBP 240k', 'In 2023 [a sum in the hundreds of thousands of pounds]'],
      ['12,000 SAR', '[a sum in the tens of thousands of riyals]'],
      ['usd 5,000', '[a sum in the thousands of dollars]'],
      // A code written on to its number.
      ['USD240k saved', '[a sum in the hundreds of thousands of dollars] saved'],
      ['GBP45k', '[a sum in the tens of thousands of pounds]'],
      ['EUR5,000', '[a sum in the thousands of euros]'],
      ['In 2023 USD240k', 'In 2023 [a sum in the hundreds of thousands of dollars]'],
    ]) {
      expect(madeGeneral(said ?? '')).toBe(general);
    }
  });

  it('is never a year, a share, a count or a version', () => {
    for (const said of [
      'In 2023 we cut delays by 30%.',
      'I trained 12 deckhands in 3 weeks.',
      'We moved to Python 3 and ran 2 crossings an hour.',
      'a 12-hour shift',
      'In 2023, 500 people came, and 5 000 more the year after.',
      // A mark that's an everyday word too, after a count that doesn't look like money.
      'Our team of 5 won the bid.',
      'I led 12 SAR missions.',
      'I drew 12 CAD plans, and 40 cad files.',
      'We flew SAR 5 missions.',
    ]) {
      expect(madeGeneral(said)).toBe(said);
    }
  });

  it('gives the number of figures in each, as a draft may say its size', () => {
    expect(figuresOfSums('We saved £240k, then $3m, then £40.')).toEqual(['6', '7', '2']);
  });
});
