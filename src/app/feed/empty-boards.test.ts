import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { emptyBoards } from './empty-boards';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const HOUR = 3_600_000;

/** A host with these companies' names, and what was asked of it: with none, there's no list. */
function host(names: unknown) {
  const asked: string[] = [];
  const now = { names, at: NOW, isDown: false };
  const send: typeof fetch = (input) => {
    const address = input instanceof Request ? input.url : input.toString();
    const path = address.replace('https://jobs.fillfree.app/', '');
    asked.push(path);
    if (now.isDown) return Promise.resolve(new Response(null, { status: 503 }));
    if (path === '2/none-1.json.gz') {
      return Promise.resolve(new Response(new Uint8Array(gzipSync(JSON.stringify(now.names)))));
    }
    const none = now.names === undefined ? {} : { none: 'none-1.json.gz' };
    return Promise.resolve(Response.json({ at: NOW, jobs: 0, shelves: {}, places: {}, ...none }));
  };
  return { of: emptyBoards(send, () => now.at), asked, now };
}

describe('the companies whose job boards are empty', () => {
  it('has one by its whole name, as it’s written there, whatever its case, accents or legal form', async () => {
    const { of } = host(['Kelpline B.V.', 'Pilot & Søner', 'Harbour Ferries']);
    expect(await of('kelpline')).toBe('Kelpline B.V.');
    expect(await of(' PILOT & soner, Ltd ')).toBe('Pilot & Søner');
    expect(await of('at kelpline')).toBe('Kelpline B.V.');
    expect(await of('Night cook at Harbour Ferries')).toBe('Harbour Ferries');
    for (const role of ['kelp', 'kelpline cook', 'harbour', 'at kelp', 'cook at', '!', '']) {
      expect(await of(role), role).toBeUndefined();
    }
  });

  it('has one known by its board’s name alone, as it was typed where that has more words', async () => {
    const { of } = host(['Harbourferries', 'Kelpline', 'Pilot Soner']);
    expect(await of('harbour ferries')).toBe('Harbour Ferries');
    expect(await of('cook at Harbour Ferries')).toBe('Harbour Ferries');
    expect(await of('harbourferries')).toBe('Harbourferries');
    expect(await of('kelpline ltd')).toBe('Kelpline');
    expect(await of('pilotsoner')).toBe('Pilot Soner');
  });

  it('has one as it’s written there where that has more in it than letters', async () => {
    const { of } = host(['Kelp-Line', 'Tide.app', 'K&P', 'Kelpwick B.V.']);
    expect(await of('kelp-line')).toBe('Kelp-Line');
    expect(await of('kelp line')).toBe('Kelp-Line');
    expect(await of('cook at tide.app')).toBe('Tide.app');
    expect(await of('k&p')).toBe('K&P');
    expect(await of('kelpwick bv')).toBe('Kelpwick B.V.');
  });

  it('is asked for whole, and once an hour, so no one hosting it learns a name', async () => {
    const { of, asked, now } = host(['Kelpline']);
    expect(asked).toEqual([]);
    expect(await Promise.all([of('kelpline'), of('harbour')])).toEqual(['Kelpline', undefined]);
    now.at += HOUR;
    await of('Kelpline');
    expect(asked).toEqual(['2/index.json', '2/none-1.json.gz']);
    now.names = ['Harbour'];
    now.at += 1;
    expect(await of('Kelpline')).toBeUndefined();
    expect(asked).toHaveLength(4);
  });

  it('is none where the host has no list, and asked for again where it couldn’t be read', async () => {
    const without = host(undefined);
    expect(await without.of('kelpline')).toBeUndefined();
    expect(without.asked).toEqual(['2/index.json']);

    const { of, now } = host(['Kelpline']);
    now.isDown = true;
    await expect(Promise.all([of('kelpline'), of('kelpline')])).rejects.toThrow('503');
    now.isDown = false;
    expect(await of('kelpline')).toBe('Kelpline');
    const wrong = host({ Kelpline: 1 });
    await expect(wrong.of('kelpline')).rejects.toThrow();
  });
});
