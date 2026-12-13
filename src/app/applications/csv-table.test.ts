import { describe, expect, it } from 'vitest';
import {
  columnsOf,
  MOST_BYTES,
  MOST_ROWS,
  rowsOf,
  separatorOf,
  tableOf,
  textOf,
} from './csv-table';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('reading a CSV', () => {
  it('reads quoted fields with separators, line breaks and doubled quotes in them', () => {
    const text = 'Title,Notes\r\n"Deck Officer, nights","Met at the fair.\nSaid ""call me""."\r\n';
    expect(rowsOf(text, ',')).toEqual([
      ['Title', 'Notes'],
      ['Deck Officer, nights', 'Met at the fair.\nSaid "call me".'],
    ]);
  });

  it('ends rows at CR LF, LF or CR, and keeps an empty last field', () => {
    expect(rowsOf('a,b\r\nc,\nd,e\rf,g', ',')).toEqual([
      ['a', 'b'],
      ['c', ''],
      ['d', 'e'],
      ['f', 'g'],
    ]);
  });

  it('keeps a quote inside a field that did not start with one', () => {
    expect(rowsOf('5" screen,ok', ',')).toEqual([['5" screen', 'ok']]);
  });

  it('takes the separator its first line uses most, outside quotes', () => {
    expect(separatorOf('Title;Company;Stage\r\n"a,b";c;d')).toBe(';');
    expect(separatorOf('Title\tCompany\nx,y,z,w\tv')).toBe('\t');
    expect(separatorOf('"Title; or role",Company\n')).toBe(',');
    expect(separatorOf('Title\n')).toBe(',');
  });

  // Windows-1252 is checked in the browser, where fillfree runs: Node's decoder reads Latin-1.
  it('reads UTF-8 with or without its byte order mark, and UTF-16', () => {
    expect(textOf(bytes('\uFEFFCafé'))).toBe('Café');
    expect(textOf(bytes('Café'))).toBe('Café');
    expect(textOf(new Uint8Array([0xff, 0xfe, 0x43, 0x00, 0xe9, 0x00]))).toBe('Cé');
  });

  it('names a column with no name by its place, and a name given twice by its count', () => {
    expect(columnsOf(['Status', ' ', 'status', 'Notes'])).toEqual([
      'Status',
      'Column 2',
      'status (2)',
      'Notes',
    ]);
  });

  it('gives a table, passing over rows of nothing but TRUE and FALSE, and widening to the longest row', () => {
    const read = tableOf(
      bytes('Title,Company\r\n\r\nDeck Officer,Island Lines\r\n,FALSE,TRUE\r\na,b,c\r\n'),
    );
    expect(read).toEqual({
      table: {
        columns: ['Title', 'Company', 'Column 3'],
        rows: [
          ['Deck Officer', 'Island Lines', ''],
          ['a', 'b', 'c'],
        ],
      },
    });
  });

  it('says why a file gives no table', () => {
    expect(tableOf(bytes(''))).toEqual({ unread: 'empty' });
    expect(tableOf(bytes('Title,Company\r\n'))).toEqual({ unread: 'empty' });
    expect(tableOf(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]))).toEqual({
      unread: 'not-csv',
    });
    expect(tableOf(new Uint8Array(MOST_BYTES + 1))).toEqual({ unread: 'too-big' });
    const many = `Title\n${'x\n'.repeat(MOST_ROWS + 1)}`;
    expect(tableOf(bytes(many))).toEqual({ unread: 'too-many' });
    const most = `Title\n${'x\n'.repeat(MOST_ROWS)}`;
    expect('table' in tableOf(bytes(most))).toBe(true);
  });
});
