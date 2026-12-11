import { describe, expect, it, vi } from 'vitest';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import type { Faces } from '../../documents/plain';
import { SOURCE_SERIF_FOR_TESTS } from '../../documents/source-serif.fixture';
import type { Typeface } from '../../documents/typefaces';
import { documentFaces } from './document-faces';

describe('each typeface’s faces, as the Documents page asks for them', () => {
  it('reads each typeface once and keeps it, apart from the others', async () => {
    const read = vi.fn((typeface: Typeface) =>
      Promise.resolve(typeface === 'inter' ? INTER_FOR_TESTS : SOURCE_SERIF_FOR_TESTS),
    );
    const faces = documentFaces(read);
    expect(await faces('inter')).toBe(INTER_FOR_TESTS);
    expect(await faces('source-serif')).toBe(SOURCE_SERIF_FOR_TESTS);
    expect(await faces('inter')).toBe(INTER_FOR_TESTS);
    expect(read.mock.calls).toEqual([['inter'], ['source-serif']]);
  });

  it('reads a typeface again where its read failed, and keeps the one that worked', async () => {
    const read = vi
      .fn<(typeface: Typeface) => Promise<Faces>>()
      .mockRejectedValueOnce(new Error('Not read'))
      .mockResolvedValue(INTER_FOR_TESTS);
    const faces = documentFaces(read);
    await expect(faces('inter')).rejects.toThrow('Not read');
    expect(await faces('inter')).toBe(INTER_FOR_TESTS);
    expect(await faces('inter')).toBe(INTER_FOR_TESTS);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
