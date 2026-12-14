import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { RecordsRepository } from '../tracker/records-repository';
import { LISTINGS, SENT_BEFORE_RATING } from './asks';
import { railAsk, ratingDue, type RailAsk } from './rail-ask';

const LISTING = 'https://store.example.test/fillfree/reviews';

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
}

/** `count` applications gone out, each added as sent. */
async function sent(records: RecordsRepository, count: number) {
  for (let each = 0; each < count; each += 1) {
    await records.addByHand({ title: `Deck Officer ${String(each)}`, stage: 'applied', sentAt: 1 });
  }
}

/** What the ask shows once it's been told of a change, or after a moment where nothing changes. */
async function settled(ask: RailAsk) {
  const stop = ask.subscribe(() => undefined);
  await new Promise((done) => setTimeout(done, 100));
  return { showing: ask.showing(), stop };
}

describe('the rating ask', () => {
  it('is due once a few applications have gone out, naming the browser’s store', () => {
    const listings = { chrome: LISTING, edge: LISTING, firefox: LISTING };
    expect(SENT_BEFORE_RATING).toBe(3);
    expect(ratingDue({ sent: 2, shown: [] }, 'chrome', listings)).toBeUndefined();
    expect(ratingDue({ sent: 3, shown: [] }, 'chrome', listings)).toEqual({
      ask: 'rating',
      store: 'the Chrome Web Store',
      listing: LISTING,
    });
    expect(ratingDue({ sent: 40, shown: [] }, 'edge', listings)).toHaveProperty(
      'store',
      'Microsoft Edge Add-ons',
    );
    expect(ratingDue({ sent: 3, shown: [] }, 'firefox', listings)).toHaveProperty(
      'store',
      'Firefox Add-ons',
    );
  });

  it('isn’t due where the browser has no listing, or once it’s been shown', () => {
    expect(ratingDue({ sent: 3, shown: [] }, 'edge', { chrome: LISTING })).toBeUndefined();
    expect(
      ratingDue({ sent: 3, shown: ['rating'] }, 'chrome', { chrome: LISTING }),
    ).toBeUndefined();
    // No browser has a listing yet, so it's due in none.
    expect(LISTINGS).toEqual({});
    for (const browser of ['chrome', 'edge', 'firefox'] as const) {
      expect(ratingDue({ sent: 3, shown: [] }, browser)).toBeUndefined();
    }
  });
});

describe('the rail’s ask', () => {
  it('shows the rating ask as the third application goes out, kept as shown at once, and closes for good once answered', async () => {
    const db = freshDb();
    const settings = new SettingsRepository(db);
    const records = new RecordsRepository(db);
    await sent(records, 2);
    const ask = railAsk({ settings, records, browser: 'chrome', listings: { chrome: LISTING } });

    const before = await settled(ask);
    expect(before.showing).toBeUndefined();
    await sent(records, 1);
    await expect.poll(() => ask.showing()).toMatchObject({ ask: 'rating', listing: LISTING });
    await expect.poll(() => settings.get('asksShown')).toEqual(['rating']);
    // Kept as shown, it stays until it's answered.
    await sent(records, 1);
    expect(ask.showing()).toMatchObject({ ask: 'rating' });

    ask.answered();
    expect(ask.showing()).toBeUndefined();
    await sent(records, 1);
    expect((await settled(ask)).showing).toBeUndefined();
    before.stop();

    // A dashboard opened later doesn't show it again.
    const later = railAsk({ settings, records, browser: 'chrome', listings: { chrome: LISTING } });
    expect((await settled(later)).showing).toBeUndefined();
  });

  it('shows it in one dashboard only, where two read it as due at once', async () => {
    const db = freshDb();
    const settings = new SettingsRepository(db);
    const records = new RecordsRepository(db);
    await sent(records, 3);
    const listings = { chrome: LISTING };
    const one = railAsk({ settings, records, browser: 'chrome', listings });
    const two = railAsk({ settings, records, browser: 'chrome', listings });

    // Opened together, each reads nothing shown before either keeps it.
    const stops = [one.subscribe(() => undefined), two.subscribe(() => undefined)];
    const showing = () => [one.showing(), two.showing()].filter((each) => each !== undefined);
    await expect.poll(showing).toHaveLength(1);
    await new Promise((done) => setTimeout(done, 200));
    expect(showing()).toHaveLength(1);
    expect(await settings.get('asksShown')).toEqual(['rating']);
    for (const stop of stops) stop();
  });

  it('shows nothing where the browser has no listing', async () => {
    const db = freshDb();
    const settings = new SettingsRepository(db);
    const records = new RecordsRepository(db);
    await sent(records, 5);

    for (const browser of ['chrome', 'edge', 'firefox'] as const) {
      expect((await settled(railAsk({ settings, records, browser }))).showing).toBeUndefined();
    }
    expect(await settings.get('asksShown')).toEqual([]);
  });
});
