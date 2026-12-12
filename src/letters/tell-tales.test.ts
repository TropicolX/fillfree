import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import type { Ask } from '../writing/rewrite';
import { PLANNER } from './letter.fixture';
import { type Drafted, withoutTellTales } from './tell-tales';

const NORTHWIND = { part: 'job', id: 'x1' } as const;
const HARBOUR = { part: 'job', id: 'x2' } as const;

/** A letter's paragraphs without their tell-tales, their AI rewriting with `sentences`. */
async function rewritten(
  paragraphs: Drafted[],
  sentences?: string[],
  { theirs = '', posting = '' } = {},
) {
  const provider = scriptedProvider(sentences === undefined ? [] : [{ value: { sentences } }]);
  const ask: Ask = async (task) => (await task.run(provider)).value;
  const words = await withoutTellTales(paragraphs, PLANNER, { theirs, posting }, ask);
  const messages = provider.requests[0]?.messages ?? [];
  return {
    words,
    asked: provider.requests.length,
    system: messages.find(({ role }) => role === 'system')?.content ?? '',
    user: messages.find(({ role }) => role === 'user')?.content ?? '',
  };
}

describe('a cover letter’s tell-tales, rewritten (SPEC 4.14)', () => {
  it('rewrites them across the letter in one light request, each in its paragraph', async () => {
    const { words, asked, system, user } = await rewritten(
      [
        { words: 'I’m passionate about routes. I plan them for 40 drivers.', at: NORTHWIND },
        { words: 'I kept the night desk calm — every handover on time.', at: HARBOUR },
      ],
      ['I care about getting routes right.', 'I kept the night desk calm, every handover on time.'],
    );

    expect(words).toEqual([
      'I care about getting routes right. I plan them for 40 drivers.',
      'I kept the night desk calm, every handover on time.',
    ]);
    expect(asked).toBe(1);
    expect(system).toContain('You rewrite single sentences from a cover letter for a job');
    expect(user).toContain(
      '<page_content source="the whole letter, as written">\nI’m passionate about routes. I plan ' +
        'them for 40 drivers.\n\nI kept the night desk calm — every handover on time.\n',
    );
  });

  it('tells a job they’ve left in the past, and the job they’re in as now', async () => {
    const { words, user } = await rewritten(
      [
        { words: 'At Northwind Freight I plan routes for 40 drivers.', at: NORTHWIND },
        { words: 'At Harbour Ferries I lead the night desk’s handovers.', at: HARBOUR },
      ],
      ['At Harbour Ferries I led the night desk’s handovers.'],
    );

    expect(words).toEqual([
      'At Northwind Freight I plan routes for 40 drivers.',
      'At Harbour Ferries I led the night desk’s handovers.',
    ]);
    expect(user).toContain(
      '1. At Harbour Ferries I lead the night desk’s handovers.\n   Why: tells a job they’ve left',
    );
  });

  it('sends nothing where nothing trips, and keeps a buzzword of their own', async () => {
    const letter = [{ words: 'I’m passionate about routes, as my resume says.', at: NORTHWIND }];
    const { words, asked } = await rewritten(letter, undefined, {
      theirs: 'Passionate route planner.',
    });
    expect(words).toEqual(['I’m passionate about routes, as my resume says.']);
    expect(asked).toBe(0);
  });

  it('keeps a word of the posting’s own that fillfree’s cards use too', async () => {
    const posting = 'Practice Studio delivers chips to 200 shops.';
    const letter = [{ words: 'I plan routes for vans that carry chips.', at: NORTHWIND }];
    expect(await rewritten(letter, undefined, { posting })).toMatchObject({
      words: ['I plan routes for vans that carry chips.'],
      asked: 0,
    });
    const dashed = [{ words: 'I plan routes — for vans that carry chips.', at: NORTHWIND }];
    const rewrite = 'I plan the routes of vans that carry chips.';
    expect((await rewritten(dashed, [rewrite], { posting })).words).toEqual([rewrite]);
  });

  it('mends what code can where the request fails, and leaves the rest', async () => {
    const { words } = await rewritten([
      { words: 'I kept the night desk calm — every handover on time!', at: HARBOUR },
      { words: 'I’d like to talk about the role.' },
    ]);
    expect(words).toEqual([
      'I kept the night desk calm, every handover on time.',
      'I’d like to talk about the role.',
    ]);
  });
});
