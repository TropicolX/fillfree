import { describe, expect, it, vi } from 'vitest';
import type { Markup, PostingPart } from '../boards/description';
import { OffscreenContract } from './contract';
import { markupReader } from './postings';

/* Reading a posting's markup from the background, here or in the offscreen document. */

const POSTING: Markup[] = [{ markup: '<h3>How to apply</h3><p>Send us a short note.</p>' }];
const PARTS: PostingPart[] = [{ headings: ['How to apply'], lines: ['Send us a short note.'] }];

/** A reader with stand-ins for the browser, and what each was asked. */
function reader({
  parsesHere = false,
  open = false,
  asked = (): Promise<PostingPart[]> => Promise.resolve(PARTS),
} = {}) {
  const seen = { looks: 0, opens: 0, asks: 0, reads: 0 };
  let isOpen = open;
  const read = markupReader({
    parsesHere,
    isOpen: () => {
      seen.looks += 1;
      return Promise.resolve(isOpen);
    },
    open: () => {
      seen.opens += 1;
      isOpen = true;
      return Promise.resolve();
    },
    ask: () => {
      seen.asks += 1;
      return asked();
    },
    read: () => {
      seen.reads += 1;
      return PARTS;
    },
  });
  return {
    read,
    seen,
    close: () => {
      isOpen = false;
    },
  };
}

describe('reading a posting’s markup from the background', () => {
  it('hands the offscreen document all a piece says of how it’s read', () => {
    const pieces: Markup[] = [
      { markup: '<p>Sails</p>', under: ['About us'], flat: true },
      { markup: '&lt;p&gt;Sails&lt;/p&gt;', escaped: true },
    ];
    expect(OffscreenContract.partsOf.request.parse({ pieces })).toEqual({ pieces });
  });

  it('reads it right there where the parser is, opening nothing', async () => {
    const at = reader({ parsesHere: true });

    expect(await at.read(POSTING)).toEqual(PARTS);
    expect(at.seen).toEqual({ looks: 0, opens: 0, asks: 0, reads: 1 });
  });

  it('opens the offscreen document once, for reads at once and after', async () => {
    const at = reader();

    expect(await Promise.all([at.read(POSTING), at.read(POSTING)])).toEqual([PARTS, PARTS]);
    expect(await at.read(POSTING)).toEqual(PARTS);
    expect(at.seen).toEqual({ looks: 1, opens: 1, asks: 3, reads: 0 });
  });

  it('opens none where it’s open already', async () => {
    const at = reader({ open: true });

    expect(await at.read(POSTING)).toEqual(PARTS);
    expect(at.seen).toEqual({ looks: 1, opens: 0, asks: 1, reads: 0 });
  });

  it('keeps the opening a later read began, though an earlier read fails after it', async () => {
    const asks: ((answered: boolean) => void)[] = [];
    const at = reader({
      asked: () =>
        new Promise<PostingPart[]>((done, failed) => {
          asks.push((answered) => {
            if (answered) done(PARTS);
            else failed(new Error('Nothing answered'));
          });
        }),
    });
    const asked = async (count: number) => {
      await vi.waitFor(() => {
        expect(asks).toHaveLength(count);
      });
    };

    // Two reads on one opening; the first fails, and the next read opens the document again.
    const first = at.read(POSTING);
    const second = at.read(POSTING);
    await asked(2);
    asks[0]?.(false);
    await expect(first).rejects.toThrow('Nothing answered');
    at.close();
    const third = at.read(POSTING);
    await asked(3);
    // The second fails after: the third's opening stands, so the fourth looks no more.
    asks[1]?.(false);
    await expect(second).rejects.toThrow('Nothing answered');
    const fourth = at.read(POSTING);
    await asked(4);
    asks[2]?.(true);
    asks[3]?.(true);
    expect(await Promise.all([third, fourth])).toEqual([PARTS, PARTS]);
    expect(at.seen).toEqual({ looks: 2, opens: 2, asks: 4, reads: 0 });
  });

  it('looks again after a read that failed, and opens it again where it was closed', async () => {
    let fails = true;
    const at = reader({
      asked: () => (fails ? Promise.reject(new Error('Nothing answered')) : Promise.resolve(PARTS)),
    });

    await expect(at.read(POSTING)).rejects.toThrow('Nothing answered');
    at.close();
    fails = false;
    expect(await at.read(POSTING)).toEqual(PARTS);
    expect(at.seen).toEqual({ looks: 2, opens: 2, asks: 2, reads: 0 });
  });
});
