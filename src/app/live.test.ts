import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppDb } from '../storage/db';
import { RecordsRepository } from '../tracker/records-repository';
import { live } from './live';

/* A value read from the database and kept read, over a database of its own. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

describe('a value kept read', () => {
  it('keeps what it last read where a later read fails, and reads again once it can', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    let broken = false;
    const counted = live(
      async () => {
        const count = await db.table('records').count();
        if (broken) throw new Error('The database is closed.');
        return count;
      },
      -1,
      { retry: 10, failed: { value: -2 } },
    );
    const shown: number[] = [];
    const stop = counted.subscribe(() => shown.push(counted.value()));
    await vi.waitFor(() => {
      expect(shown).toEqual([0]);
    });

    broken = true;
    await db.table('records').put({ id: 'r1', updatedAt: 1 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(counted.value()).toBe(0);
    broken = false;
    await vi.waitFor(() => {
      expect(counted.value()).toBe(1);
    });
    expect(shown).not.toContain(-2);
    stop();
  });

  it('leaves a save beside it whole, as it’s first read while the database opens', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const records = new RecordsRepository(db);
    const address = 'https://careers.practice-studio.example/jobs/7';
    // What a save's answer goes by: its write is in the transaction the save began.
    const inItsOwn: boolean[] = [];
    db.records.hook('creating', (_key, _record, trans) => {
      inItsOwn.push((trans as { explicit?: boolean }).explicit === true);
    });
    const kept = live(() => records.at(address), undefined);
    const stop = kept.subscribe(() => undefined);

    const saved = await records.keep({ address, title: 'Harbour Pilot' });

    expect(inItsOwn).toEqual([true]);
    await vi.waitFor(() => {
      expect(kept.value()?.id).toBe(saved.id);
    });
    stop();
  });
});
