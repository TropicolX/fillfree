import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyName, type Connection } from '../../ai/connection';
import { Connections, DEFAULT_CAPABILITIES } from '../../ai/connections';
import { SecretStore } from '../../secrets/secret-store';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import type { TotalsSwitch } from '../../totals/switch';
import type { Live } from '../live';
import { standingOf, type Standing } from './standing';

/* How each part of Settings stands, over a database of its own. */

const opened: AppDb[] = [];
const kept: SecretStore[] = [];
const stops: (() => void)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
  for (const secrets of kept.splice(0)) await secrets.deleteAll();
});

const KEY: Connection = {
  id: 'one',
  kind: 'openai',
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES.openai,
};

function standing(totals: Partial<TotalsSwitch> = {}) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const settings = new SettingsRepository(db);
  const secrets = new SecretStore(crypto.randomUUID());
  kept.push(secrets);
  const connections = new Connections(settings, secrets);
  const stands = standingOf({
    connections,
    settings,
    totals: {
      read: () => settings.get('totalsOn'),
      keep: (on) => Promise.resolve(on),
      ...totals,
    },
  });
  return { stands, settings, connections, secrets };
}

/** Follows one of them, as its tile does, and what it says now. */
function follow<K extends keyof Standing>(
  stands: Standing,
  key: K,
): () => ReturnType<Standing[K]['value']> {
  const each: Live<unknown> = stands[key];
  stops.push(each.subscribe(() => undefined));
  return () => each.value() as ReturnType<Standing[K]['value']>;
}

describe('how each part of Settings stands', () => {
  it('says each as it’s kept, and again as it changes', async () => {
    const { stands, settings, connections } = standing();
    const ai = follow(stands, 'ai');
    const mode = follow(stands, 'mode');
    const jobs = follow(stands, 'jobs');
    const totals = follow(stands, 'totals');
    // Not read yet, so nothing's said, and nothing's said wrongly.
    expect([ai(), mode(), jobs(), totals()]).toEqual([undefined, undefined, undefined, undefined]);
    await vi.waitFor(() => {
      expect([ai(), mode(), totals()]).toEqual([{ is: 'none' }, 'review-before-submit', true]);
      expect(jobs()).toEqual({ places: ['everywhere'], employers: 0 });
    });

    await connections.save(KEY, 'key-for-a-test-not-real');
    await settings.set('agentMode', 'auto-submit');
    await settings.set('boardPlaces', []);
    await settings.set('feedEmployers', [
      { board: 'ashby', name: 'kelpline', company: 'Kelpline' },
    ]);
    await settings.set('totalsOn', false);
    await vi.waitFor(() => {
      expect([ai(), mode(), jobs(), totals()]).toEqual([
        { is: 'in-use', name: 'Your OpenAI key' },
        'auto-submit',
        { places: [], employers: 1 },
        false,
      ]);
    });
  });

  it('says theirs is signed out where a backup came back without its key, till it’s pasted', async () => {
    const { stands, connections, secrets } = standing();
    const ai = follow(stands, 'ai');
    await connections.save(KEY, 'key-for-a-test-not-real');
    await vi.waitFor(() => {
      expect(ai()).toEqual({ is: 'in-use', name: 'Your OpenAI key' });
    });
    // Gone from its own store, with nothing in settings changed, as an ended session is.
    await secrets.delete(keyName(KEY.id));
    await vi.waitFor(() => {
      expect(ai()).toEqual({ is: 'signed-out' });
    });
    await connections.setKey(KEY.id, 'key-for-a-test-not-real');
    await vi.waitFor(() => {
      expect(ai()).toEqual({ is: 'in-use', name: 'Your OpenAI key' });
    });
  });

  it('follows Firefox’s permission for the totals, given or taken away in Firefox', async () => {
    let changed: (on: boolean) => void = () => undefined;
    const stop = vi.fn();
    const { stands } = standing({
      read: () => Promise.resolve(false),
      watch: (listener) => {
        changed = listener;
        return stop;
      },
    });
    const heard = vi.fn();
    const leave = stands.totals.subscribe(heard);
    await vi.waitFor(() => {
      expect(stands.totals.value()).toBe(false);
    });
    changed(true);
    expect([stands.totals.value(), heard.mock.calls.length]).toEqual([true, 2]);

    leave();
    expect(stop).toHaveBeenCalledOnce();
    // Gone, it isn't told of anything more.
    changed(false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('leaves the totals unsaid where Firefox can’t be asked', async () => {
    const { stands } = standing({
      read: () => Promise.reject(new Error('no permissions here')),
      watch: () => () => undefined,
    });
    const heard = vi.fn();
    stops.push(stands.totals.subscribe(heard));
    await new Promise((done) => setTimeout(done, 20));
    expect([stands.totals.value(), heard.mock.calls.length]).toEqual([undefined, 0]);
  });
});
