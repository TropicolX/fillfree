import { expect, it } from 'vitest';
import { textOf } from './csv-table';

it('reads a file that is not UTF-8 as Windows-1252, as Excel’s plain CSV is written', () => {
  expect(textOf(new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x20, 0x92, 0x80]))).toBe('Café ’€');
});
