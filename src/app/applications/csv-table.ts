/*
 * Reading a CSV that a spreadsheet or a tracker wrote, for "Import CSV" (SPEC 4.11; DESIGN 7,
 * "Importing applications from a CSV"): its text, whatever it was saved in; its separator; its
 * rows as RFC 4180 has them; and its columns, by the names its first row gives them, or the row
 * of names under a template's title.
 */

/** The most rows a file brings, under its row of names, and the most bytes it can be. */
export const MOST_ROWS = 5000;
export const MOST_BYTES = 5 * 1024 * 1024;

/** How far down its separator is looked for, in lines, and its row of names, in rows. */
const FIRST_LINES = 10;

/** The files the picker offers: what spreadsheets save as CSV or text with tabs, or a zip of it. */
export const CSV_TYPES = [
  '.csv',
  '.tsv',
  '.txt',
  '.zip',
  'text/csv',
  'text/tab-separated-values',
  'application/zip',
];

/** A file's rows under the names of its columns, each row as long as the names. */
export interface Table {
  columns: string[];
  rows: string[][];
}

/** Why a file gives no table: nothing under its first row, not text, or too much of it. */
export type Unread = 'empty' | 'not-csv' | 'too-big' | 'too-many';

export type TableRead = { table: Table } | { unread: Unread };

/**
 * A file's text: UTF-16 where its byte order mark says so (Excel's "Unicode Text"); else UTF-8,
 * its byte order mark dropped; else Windows' Western encoding, which Excel's plain "CSV" is
 * written in.
 */
export function textOf(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Text no spreadsheet writes: a zero byte, or a control character but tabs and line ends. */
function isBinary(text: string): boolean {
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code < 9 || (code > 13 && code < 32)) return true;
  }
  return false;
}

/**
 * The separator its first line with one uses most, outside quotes: a comma, a semicolon or a tab.
 * A template's title can be a line on its own, with none.
 */
export function separatorOf(text: string): string {
  const counts = new Map([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ]);
  let quoted = false;
  let lines = 0;
  let previous = '';
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' || previous !== '\r') lines += 1;
      if (lines >= FIRST_LINES || [...counts.values()].some((count) => count > 0)) break;
    } else if (!quoted && counts.has(char)) counts.set(char, (counts.get(char) ?? 0) + 1);
    previous = char;
  }
  let best = ',';
  for (const [separator, count] of counts) {
    if (count > (counts.get(best) ?? 0)) best = separator;
  }
  return best;
}

/**
 * Its rows, as RFC 4180 has them: a field in quotes keeps its separators and line breaks, and two
 * quotes in it are one. Rows end with CR LF, LF or CR. A quote inside a field that didn't start
 * with one is kept as it is, as spreadsheets read it.
 */
export function rowsOf(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  const end = text.length;
  while (at <= end) {
    let field = '';
    if (text[at] === '"') {
      at += 1;
      for (;;) {
        const quote = text.indexOf('"', at);
        if (quote === -1) {
          field += text.slice(at);
          at = end;
          break;
        }
        field += text.slice(at, quote);
        if (text[quote + 1] === '"') {
          field += '"';
          at = quote + 2;
        } else {
          at = quote + 1;
          break;
        }
      }
    }
    let stop = at;
    while (stop < end && text[stop] !== separator && text[stop] !== '\n' && text[stop] !== '\r') {
      stop += 1;
    }
    field += text.slice(at, stop);
    row.push(field);
    if (stop >= end) {
      rows.push(row);
      break;
    }
    if (text[stop] === separator) {
      at = stop + 1;
      continue;
    }
    rows.push(row);
    row = [];
    at = stop + (text[stop] === '\r' && text[stop + 1] === '\n' ? 2 : 1);
    if (at >= end) break;
  }
  return rows;
}

/** Each column's name: as written, "Column 4" where it has none, "Status (2)" where it's twice. */
export function columnsOf(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((written, index) => {
    const name = written.trim() === '' ? `Column ${String(index + 1)}` : written.trim();
    const key = name.toLowerCase();
    const times = (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    return times === 1 ? name : `${name} (${String(times)})`;
  });
}

/** A field with nothing in it, or a box unticked or ticked, as a sheet writes one. */
const blank = (field: string): boolean => /^(?:true|false)?$/iu.test(field.trim());

/**
 * Where its row of names is: the first row, unless one in the first ten names two or more of the
 * columns `named` counts, and more than the first, as a template has a title and a line of help
 * above its names.
 */
function namesAt(rows: readonly string[][], named: (row: readonly string[]) => number): number {
  let at = 0;
  let most = Math.max(named(rows[0] ?? []), 1);
  for (const [index, row] of rows.slice(1, FIRST_LINES).entries()) {
    const count = named(row);
    if (count > most) {
      at = index + 1;
      most = count;
    }
  }
  return at;
}

/**
 * A file as a table, or why it isn't one. Its columns are named by its row of names (`named`
 * counts the columns fillfree knows in a row), and the rows above that are passed over. So are
 * rows with nothing in them but TRUE and FALSE, as a template's rows of unticked boxes go on under
 * its last one. A row longer than the names gives its extra fields columns of their own.
 */
export function tableOf(
  bytes: Uint8Array,
  named: (row: readonly string[]) => number = () => 0,
): TableRead {
  if (bytes.byteLength > MOST_BYTES) return { unread: 'too-big' };
  const text = textOf(bytes);
  if (isBinary(text)) return { unread: 'not-csv' };
  const rows = rowsOf(text, separatorOf(text)).filter((row) => !row.every(blank));
  const [head, ...body] = rows.slice(namesAt(rows, named));
  if (head === undefined || body.length === 0) return { unread: 'empty' };
  if (body.length > MOST_ROWS) return { unread: 'too-many' };
  const width = Math.max(head.length, ...body.map((row) => row.length));
  const names = Array.from({ length: width }, (_, index) => head[index] ?? '');
  return {
    table: {
      columns: columnsOf(names),
      rows: body.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? '')),
    },
  };
}
