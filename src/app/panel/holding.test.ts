import { describe, expect, it, vi } from 'vitest';
import type { Sorted } from '../../questions/sort';
import type { Checked } from '../../writing/checked';
import type { Answering } from '../../writing/write';
import { holding, type AiServices } from './holding';

/*
 * The panel's AI services, held for an application whose employer asks for no AI until the person
 * chooses theirs (SPEC 2.4): held, none of them reaches their AI; let go, each is passed through.
 */

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const APPLICATION = { address: ADDRESS, title: 'Deck Officer at Harbour Ferries' };
const ANSWERING = {} as Answering;
const ASKED = { signal: new AbortController().signal };
const CHECKED: Checked = { ok: true, words: 'I kept the ferry running.', broken: [] };
const SORTED: Sorted = { kind: 'about-you', asked: true, taps: ['Teaching the crew'] };
const NOW = 'What draws you to Coastal Crossings?';
const THEN = 'Why do you want to work at Harbour Ferries?';
const WAYS = { does: ['Sort by deadline', 'Ask the skipper'], uses: [] };

/** Every AI service, each a fake that answers as an AI would, and the hold over them. */
function services() {
  const asking = {
    entries: [],
    notAsked: [],
    canHear: true,
    chosen: {},
    polish: 'light',
    twoShown: 0,
  } as unknown as Awaited<ReturnType<NonNullable<AiServices['stories']>['asking']>>;
  const ai = {
    asking: vi.fn(() => Promise.resolve(asking)),
    keep: vi.fn(() => Promise.resolve({ id: 'story-1' })),
    hear: vi.fn(() => Promise.resolve(['They kept the ferry running.'])),
    views: vi.fn(() => Promise.resolve(['The crew comes first.'])),
    ways: vi.fn(() => Promise.resolve(WAYS)),
    sort: vi.fn(() => Promise.resolve(SORTED)),
    match: vi.fn(() => Promise.resolve(new Map([[NOW, THEN]]))),
    hooks: vi.fn(() => Promise.resolve({ hooks: [], planted: [] })),
    find: vi.fn(() => Promise.resolve({ domain: 'harbourferries.example', allowed: true })),
    read: vi.fn(() => Promise.resolve({ read: true as const, hooks: [], planted: [] })),
    search: vi.fn(() => Promise.resolve({ name: 'Harbour Ferries', account: 'Anthropic' })),
    run: vi.fn(() => Promise.resolve({ read: true as const, hooks: [], planted: [] })),
    write: vi.fn(() => Promise.resolve(CHECKED)),
    two: vi.fn(() => Promise.resolve([CHECKED, CHECKED] as const)),
    shown: vi.fn(() => Promise.resolve()),
    pick: vi.fn(() => Promise.resolve()),
  };
  const hold = { now: true };
  const held = holding(() => hold.now, {
    stories: { asking: ai.asking, keep: ai.keep, hear: ai.hear },
    views: ai.views,
    ways: ai.ways,
    sort: ai.sort,
    match: ai.match,
    hooks: ai.hooks,
    site: { find: ai.find, read: ai.read },
    webSearch: { find: ai.search, run: ai.run },
    write: ai.write,
    two: { write: ai.two, shown: ai.shown, pick: ai.pick },
  });
  return { ai, hold, held };
}

/** Calls every held service once, as the panel would; what each gave. */
async function everyOne(held: AiServices) {
  return {
    canHear: (await held.stories?.asking())?.canHear,
    heard: await held.stories?.hear?.('I ran the night ferry.', [], APPLICATION),
    views: await held.views?.('What matters most at sea?', APPLICATION),
    ways: await held.ways?.('How do you prioritise at sea?', APPLICATION),
    sorted: await held.sort?.('What will the crew learn from you?', APPLICATION),
    matched: [...((await held.match?.([NOW], [THEN], APPLICATION)) ?? [])],
    site: await held.site?.find(ADDRESS),
    siteRead: await held.site?.read(ADDRESS, APPLICATION),
    search: await held.webSearch?.find(ADDRESS),
    searchRun: await held.webSearch?.run(ADDRESS, APPLICATION),
    written: await held.write?.(ANSWERING, ASKED),
    two: await held.two?.write(ANSWERING, ['Plainly.', 'Warmly.'], ASKED),
  };
}

describe('holding their AI (SPEC 2.4)', () => {
  it('asks their AI nothing while held, and the panel works as it does with none', async () => {
    const { ai, held } = services();

    expect(await everyOne(held)).toEqual({
      canHear: false,
      heard: [],
      views: [],
      ways: { does: [], uses: [] },
      sorted: undefined,
      matched: [],
      site: undefined,
      siteRead: { read: false },
      search: undefined,
      searchRun: { read: false },
      written: undefined,
      two: undefined,
    });
    for (const service of [
      ai.hear,
      ai.views,
      ai.ways,
      ai.sort,
      ai.match,
      ai.find,
      ai.read,
      ai.search,
      ai.run,
      ai.write,
      ai.two,
    ])
      expect(service).not.toHaveBeenCalled();
  });

  it('reads the posting’s hooks in code alone while held, and with their AI once let go', async () => {
    const { ai, hold, held } = services();

    await held.hooks?.(ADDRESS, APPLICATION);
    hold.now = false;
    await held.hooks?.(ADDRESS, APPLICATION);

    expect(ai.hooks.mock.calls).toEqual([
      [ADDRESS, APPLICATION, { withAi: false }],
      [ADDRESS, APPLICATION, { withAi: true }],
    ]);
  });

  it('passes everything through once let go, and holds again when asked', async () => {
    const { ai, hold, held } = services();

    hold.now = false;
    expect(await everyOne(held)).toEqual({
      canHear: true,
      heard: ['They kept the ferry running.'],
      views: ['The crew comes first.'],
      ways: WAYS,
      sorted: SORTED,
      matched: [[NOW, THEN]],
      site: { domain: 'harbourferries.example', allowed: true },
      siteRead: { read: true, hooks: [], planted: [] },
      search: { name: 'Harbour Ferries', account: 'Anthropic' },
      searchRun: { read: true, hooks: [], planted: [] },
      written: CHECKED,
      two: [CHECKED, CHECKED],
    });
    for (const service of [
      ai.hear,
      ai.views,
      ai.ways,
      ai.sort,
      ai.match,
      ai.find,
      ai.read,
      ai.search,
      ai.run,
      ai.write,
      ai.two,
    ])
      expect(service).toHaveBeenCalledOnce();

    hold.now = true;
    expect((await everyOne(held)).written).toBeUndefined();
    expect(ai.write).toHaveBeenCalledOnce();
  });

  it('keeps stories, counts the two versions shown and keeps a pick as ever: none asks their AI', () => {
    const { ai, held } = services();

    expect(held.stories?.keep).toBe(ai.keep);
    expect(held.two?.shown).toBe(ai.shown);
    expect(held.two?.pick).toBe(ai.pick);
  });

  it('leaves out what was left out', () => {
    expect(holding(() => true, {})).toEqual({});
  });
});
