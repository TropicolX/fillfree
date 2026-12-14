import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FEED_ALARM } from '../background/feed';
import { QUEUE_ALARM } from '../background/queue';
import { RESUME_ALARM } from '../background/queue-allowance';
import { Shelf } from '../bank/entry';
import { everyShelf } from '../bank/every-shelf.fixture';
import { BankRepository } from '../bank/repository';
import { setLogSink } from '../lib/logger';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { SecretStore } from '../secrets/secret-store';
import { AppDb } from './db';
import { deleteAllData, standardWipeSteps } from './delete-all';
import { SettingsRepository } from './settings';

let db: AppDb;
let secrets: SecretStore;
let restoreLog: () => void;

beforeEach(() => {
  fakeBrowser.reset();
  db = new AppDb(crypto.randomUUID());
  secrets = new SecretStore(crypto.randomUUID());
  restoreLog = setLogSink(() => undefined);
});
afterEach(async () => {
  restoreLog();
  db.close();
  await Dexie.delete(db.name);
  await secrets.deleteAll();
});

describe('deleteAllData', () => {
  it('removes every record, key, token and stored value, and fillfree keeps working', async () => {
    await new SettingsRepository(db).set('theme', 'dark');
    const profile = await new ProfilesRepository(db).create({ name: 'Product designer' });
    // One entry on each shelf of the answer bank (SPEC 4.14).
    const bank = new BankRepository(db);
    for (const entry of everyShelf(profile.id, 'record-1')) await bank.create(entry);
    expect(new Set((await db.bank.toArray()).map(({ shelf }) => shelf))).toEqual(
      new Set(Shelf.options),
    );
    await secrets.set('provider:gemini:api-key', 'gemini-test-value-not-a-real-key');
    await browser.storage.local.set({ lastFeedRefresh: 1 });
    await browser.storage.session.set({ agentRun: 'r1' });
    await browser.alarms.create(RESUME_ALARM, { when: Date.now() + 60_000 });
    await browser.alarms.create(QUEUE_ALARM, { periodInMinutes: 1 });
    await browser.alarms.create(FEED_ALARM, { periodInMinutes: 20 });
    await browser.notifications.create('fillfree-queue-1', {
      type: 'basic',
      iconUrl: 'icon/128.png',
      title: 'Your queue is waiting',
      message: 'It carries on at 01:00.',
    });

    const sites = { removeAllowedSites: vi.fn(() => Promise.resolve()) };
    // The ChatGPT session is ended at OpenAI while its token is still there to revoke.
    let keysWhenSigningOut: string[] = [];
    const chatgpt = {
      signOut: vi.fn(async () => {
        keysWhenSigningOut = await secrets.names();
        return { confirmed: true };
      }),
    };

    expect(await deleteAllData(standardWipeSteps(db, secrets, sites, chatgpt))).toEqual({
      failed: [],
    });

    expect(sites.removeAllowedSites).toHaveBeenCalledOnce();
    expect(keysWhenSigningOut).toEqual(['provider:gemini:api-key']);

    expect(await db.settings.count()).toBe(0);
    expect(await db.profiles.count()).toBe(0);
    expect(await db.bank.count()).toBe(0);
    expect(await secrets.names()).toEqual([]);
    expect(await browser.storage.local.get(null)).toEqual({});
    expect(await browser.storage.session.get(null)).toEqual({});
    // Nothing set to wake to what's gone, and nothing left showing. The feed's refresh stays, as
    // a fresh install has it: the background sets it again only as it starts.
    expect((await browser.alarms.getAll()).map(({ name }) => name)).toEqual([FEED_ALARM]);
    expect(await browser.notifications.getAll()).toEqual({});
    // A fresh start: the same objects work again on empty stores.
    await new ProfilesRepository(db).create({ name: 'After' });
    expect(await db.profiles.count()).toBe(1);
  });

  it('says so when OpenAI could not confirm the ChatGPT sign-out, and removes the rest', async () => {
    await secrets.set('provider:chatgpt:account', '{"hostId":"urn:uuid:test"}');
    const sites = { removeAllowedSites: () => Promise.resolve() };
    const chatgpt = { signOut: () => Promise.resolve({ confirmed: false }) };

    expect(await deleteAllData(standardWipeSteps(db, secrets, sites, chatgpt))).toEqual({
      failed: ['Your ChatGPT sign-in at OpenAI'],
    });
    expect(await secrets.names()).toEqual([]);
  });

  it('runs every step even when one fails, and names what was left', async () => {
    const ran: string[] = [];
    const result = await deleteAllData([
      { label: 'First', run: () => Promise.resolve(void ran.push('first')) },
      { label: 'Stuck', run: () => Promise.reject(new Error('locked')) },
      { label: 'Last', run: () => Promise.resolve(void ran.push('last')) },
    ]);
    expect(ran).toEqual(['first', 'last']);
    expect(result).toEqual({ failed: ['Stuck'] });
  });
});
