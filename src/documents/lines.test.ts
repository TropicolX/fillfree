import { describe, expect, it, vi } from 'vitest';
import { widthOf, type Face } from './fonts';
import type * as Fonts from './fonts';
import { INTER_FOR_TESTS } from './inter.fixture';
import { linesOf, type Line, type Run } from './lines';

/** How many characters have been shaped to measure them, `widthOf` passed through unchanged. */
const shaped = vi.hoisted(() => ({ count: 0 }));
vi.mock('./fonts', async (importOriginal) => {
  const original = await importOriginal<typeof Fonts>();
  return {
    ...original,
    widthOf: (...args: Parameters<typeof original.widthOf>) => {
      shaped.count += args[1].length;
      return original.widthOf(...args);
    },
  };
});

const { regular, bold } = INTER_FOR_TESTS;

const run = (text: string, face: Face = regular, size = 11): Run => ({ text, face, size });
const w = (text: string, face: Face = regular, size = 11) => widthOf(face, text, size);
const textsOf = (lines: readonly Line[]) =>
  lines.map((line) => line.parts.map(({ text }) => text).join(''));

const PARAGRAPH =
  'Piloted container ships and ferries through the Ystad approaches in all weather, kept the ' +
  'harbour’s night roster for a crew of twelve, and trained four new pilots to their Class 1 ' +
  'licence over two winters of ice.';

describe('a paragraph broken into lines', () => {
  it('fills a line with the words that fit, and starts the next with the one that doesn’t', () => {
    for (const width of [120, 200, 310, 455]) {
      const lines = textsOf(linesOf([run(PARAGRAPH)], width));
      expect(lines.join(' ')).toBe(PARAGRAPH);
      lines.forEach((line, index) => {
        expect(w(line)).toBeLessThanOrEqual(width);
        const next = lines[index + 1]?.split(' ')[0];
        if (next !== undefined) expect(w(`${line} ${next}`)).toBeGreaterThan(width);
      });
    }
  });

  it('measures a line as it’s set, and leaves out the space it ends on', () => {
    const [first, second] = linesOf([run('Linnea Haverkamp pilots')], w('Linnea Haverkamp'));
    expect(first?.parts.map(({ text }) => text)).toEqual(['Linnea Haverkamp']);
    expect(first?.width).toBe(w('Linnea Haverkamp'));
    expect(second?.parts.map(({ text }) => text)).toEqual(['pilots']);
  });

  it('sets white space as one space between words', () => {
    expect(textsOf(linesOf([run('  Linnea \t Haverkamp  ')], 400))).toEqual(['Linnea Haverkamp']);
  });

  it('breaks after a hyphen or a dash inside a word', () => {
    // Wide enough for two letters past the dash, where a word too wide for the line would be cut.
    const halves = (first: string, second: string) => {
      const width = Math.max(w(first + second.slice(0, 2)), w(second));
      expect(w(first + second)).toBeGreaterThan(width);
      return textsOf(linesOf([run(first + second)], width));
    };
    expect(halves('harbour-', 'pilot')).toEqual(['harbour-', 'pilot']);
    expect(halves('pilot\u2014', 'captain')).toEqual(['pilot\u2014', 'captain']);
    expect(halves('2020\u2013', '2024')).toEqual(['2020\u2013', '2024']);
  });

  it('never breaks at a no-break space', () => {
    expect(textsOf(linesOf([run('pilot Class 1')], w('pilot Class')))).toEqual([
      'pilot Class',
      '1',
    ]);
    expect(textsOf(linesOf([run('pilot Class\u00A01')], w('pilot Class')))).toEqual([
      'pilot',
      'Class\u00A01',
    ]);
  });

  it('keeps a run set whole on one line, breaking before it rather than at its spaces or dashes', () => {
    const whole = (text: string): Run => ({ ...run(text), whole: true });
    const address = 'linkedin.com/in/linnea-haverkamp';
    // Room for the address, and for the line's start and the address's first half, but not both.
    const width = Math.max(w(address), w('Ystad, Sweden · linkedin.com/in/linnea-'));
    expect(w(`Ystad, Sweden · ${address}`)).toBeGreaterThan(width);
    expect(textsOf(linesOf([run('Ystad, Sweden · '), run(address)], width))).toEqual([
      'Ystad, Sweden · linkedin.com/in/linnea-',
      'haverkamp',
    ]);
    expect(textsOf(linesOf([run('Ystad, Sweden · '), whole(address)], width))).toEqual([
      'Ystad, Sweden ·',
      address,
    ]);
    const phone = '+46 70 123 45 67';
    expect(textsOf(linesOf([run('Ystad · '), whole(phone)], w('Ystad · +46 70 123')))).toEqual([
      'Ystad ·',
      phone,
    ]);
    // A line break still breaks it.
    expect(textsOf(linesOf([whole('+46 70\n123 45 67')], 400))).toEqual(['+46 70', '123 45 67']);
  });

  it('leaves out a separator a line ends after, and never starts a line with one', () => {
    const whole = (text: string): Run => ({ ...run(text), whole: true });
    const runs = [
      whole('Ystad, Sweden'),
      { ...whole(' \u00B7 '), separator: true },
      whole('linkedin.com/in/linnea-haverkamp'),
    ];
    const both = 'Ystad, Sweden \u00B7 linkedin.com/in/linnea-haverkamp';
    expect(textsOf(linesOf(runs, w(both)))).toEqual([both]);
    // Room for the address alone, and for the place and the separator, but not for all three.
    const width = Math.max(w('Ystad, Sweden \u00B7 '), w('linkedin.com/in/linnea-haverkamp'));
    expect(w(both)).toBeGreaterThan(width);
    const lines = linesOf(runs, width);
    expect(textsOf(lines)).toEqual(['Ystad, Sweden', 'linkedin.com/in/linnea-haverkamp']);
    expect(lines[0]?.width).toBeCloseTo(w('Ystad, Sweden'), 9);
  });

  it('cuts a run set whole that’s wider than the line on its own, as it cuts a word', () => {
    const lines = linesOf(
      [{ ...run('linkedin.com/in/linnea-haverkamp'), whole: true }],
      w('linkedin.com/in/lin'),
    );
    expect(textsOf(lines)).toEqual(['linkedin.com/in/lin', 'nea-haverkamp']);
  });

  it('breaks a word wider than the line between its letters, as late as it fits', () => {
    expect(textsOf(linesOf([run('Haverkampsvägen 4')], w('Haverkamp')))).toEqual([
      'Haverkamp',
      'svägen 4',
    ]);
    // A letter and the mark on it stay together, and one wider than the line has a line of its own.
    expect(textsOf(linesOf([run('q\u0303q\u0303')], 1))).toEqual(['q\u0303', 'q\u0303']);
  });

  it('starts a new line at a line break, and keeps an empty line', () => {
    expect(textsOf(linesOf([run('Ystad \n Malmö')], 400))).toEqual(['Ystad', 'Malmö']);
    expect(textsOf(linesOf([run('Ystad\r\n\nMalmö\n')], 400))).toEqual(['Ystad', '', 'Malmö']);
  });

  it('places the runs on a line one after another, each measured on its own', () => {
    const [line] = linesOf([run('Harbour pilot', bold), run(', Ystad')], 400);
    expect(line?.parts.map(({ text, x }) => [text, x])).toEqual([
      ['Harbour pilot', 0],
      [', Ystad', w('Harbour pilot', bold)],
    ]);
    expect(line?.width).toBeCloseTo(w('Harbour pilot', bold) + w(', Ystad'), 9);
  });

  it('keeps a word that spans two runs whole', () => {
    const width = w('Lead', bold) + w('ing');
    const [first, second] = linesOf([run('Lead', bold), run('ing the crews')], width);
    expect(first?.parts.map(({ text }) => text)).toEqual(['Lead', 'ing']);
    expect(second?.parts[0]?.text).toMatch(/^the/);
  });

  it('sets the text as documents set it, at the run’s size', () => {
    const [line] = linesOf([run('o\uFB03ce', regular, 22)], 400);
    expect(line?.parts.map(({ text }) => text)).toEqual(['office']);
    expect(line?.width).toBe(w('office', regular, 22));
  });

  it('sets a grapheme a line at a width under 0 or not a number, and all at an endless one', () => {
    expect(textsOf(linesOf([run('ab cd')], -1))).toEqual(['a', 'b', 'c', 'd']);
    expect(textsOf(linesOf([run('ab cd')], Number.NaN))).toEqual(['a', 'b', 'c', 'd']);
    expect(textsOf(linesOf([run('ab cd')], Number.POSITIVE_INFINITY))).toEqual(['ab cd']);
  });

  it('makes an empty line only where the text has one, however narrow the line', () => {
    expect(textsOf(linesOf([run('ab\ncd')], 0))).toEqual(['a', 'b', 'c', 'd']);
    expect(textsOf(linesOf([run('a\n\nb')], 0))).toEqual(['a', '', 'b']);
    for (const text of ['ab cd', 'ab\ncd', 'ab \n cd', 'a\n\nb', 'Haverkamp\nYstad 4']) {
      for (const width of [0, w('H') / 2, w('Hav')]) {
        const empty = textsOf(linesOf([run(text)], width)).filter((line) => line === '');
        expect(empty.length, `${JSON.stringify(text)} at ${String(width)}`).toBe(
          text.includes('\n\n') ? 1 : 0,
        );
      }
    }
  });

  it('gives a paragraph with no words no lines', () => {
    expect(linesOf([run('')], 400)).toEqual([]);
    expect(linesOf([run(' \t ')], 400)).toEqual([]);
  });

  it('measures a line in full where its stretches set apart would mislead', () => {
    // Inter kerns a hyphen against a capital T, so "A-T" sets narrower whole than in two.
    const tight = w('A-T');
    expect(tight).toBeLessThan(w('A-') + w('T'));
    expect(textsOf(linesOf([run('A-T')], tight))).toEqual(['A-T']);
    // And sets a hyphen after an asterisk wider before a letter than at a line's end.
    const apart = w('*-') + w('A');
    expect(w('*-A')).toBeGreaterThan(apart);
    expect(textsOf(linesOf([run('*-A')], apart))).toEqual(['*-', 'A']);
  });

  it('shapes a paragraph under four times over, however many words its lines hold', () => {
    const text = Array.from({ length: 6 }, () => PARAGRAPH).join(' ');
    for (const width of [300, 487, 1200]) {
      shaped.count = 0;
      linesOf([run(text)], width);
      expect(shaped.count / text.length, `at ${String(width)}`).toBeLessThan(4);
    }
  });
});
