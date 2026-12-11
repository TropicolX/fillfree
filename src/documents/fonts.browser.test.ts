import { describe, expect, it } from 'vitest';
import { lacks, loadFace, setAs, widthOf } from './fonts';
import { INTER } from './inter';

/* The document fonts as the extension ships them, fetched from their addresses in the build. */

describe('the fonts documents are set in, as shipped', () => {
  it('loads Inter, regular and bold, and measures it as it does from the package', async () => {
    const [regular, bold] = await Promise.all([loadFace(INTER.regular), loadFace(INTER.bold)]);
    expect(regular.files).toHaveLength(5);
    expect(widthOf(regular, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(169.7266, 4);
    expect(widthOf(bold, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(175.4146, 4);
    expect(lacks(bold, 'Łukasz Nguyễn Αθήνα Москва')).toEqual([]);
    // Each browser's own reading of Unicode's default ignorables.
    expect(setAs('re\u00ADuse\u200B \u2764\uFE0F')).toBe('reuse \u2764');
  });

  it('says so where a file can’t be read', async () => {
    await expect(loadFace(['/not-a-font.woff'])).rejects.toThrow(
      'A document font couldn’t be read: 404',
    );
  });
});
