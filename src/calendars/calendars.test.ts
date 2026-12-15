import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLogSink } from '../lib/logger';
import { SecretStore } from '../secrets/secret-store';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { addressOf, calendars, shownOf, type CalendarDeps } from './calendars';

/* The calendars a person adds in Settings, over a database of their own and made-up calendars. */

const opened: (AppDb | SecretStore)[] = [];
afterEach(async () => {
  for (const each of opened.splice(0)) {
    if (each instanceof SecretStore) await each.deleteAll();
    else {
      each.close();
      await Dexie.delete(each.name);
    }
  }
});

const NOW = Date.UTC(2026, 11, 10, 9);

const calendarOf = (titles: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...titles.flatMap((title, at) => [
      'BEGIN:VEVENT',
      `UID:event-${String(at)}@calendar.example`,
      `SUMMARY:${title}`,
      `DTSTART:2026121${String(at + 1)}T130000Z`,
      `DTEND:2026121${String(at + 1)}T134500Z`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n');

const CALENDAR = calendarOf(['Fleet planner, Northwind Freight', 'Dentist']);

const GOOGLE =
  'https://calendar.google.com/calendar/ical/ama.mensah%40example.com/private-k3y/basic.ics';
const GOOGLE_TOO =
  'https://calendar.google.com/calendar/ical/ama.work%40example.com/private-z9x/basic.ics';
const OUTLOOK = 'https://outlook.office365.com/owa/calendar/abc123/def456/calendar.ics';

/** A calendar service with a browser that says yes and sites that answer with `answer`. */
function setUp(answer: () => Promise<Response> = () => Promise.resolve(new Response(CALENDAR))) {
  const db = new AppDb(crypto.randomUUID());
  const secrets = new SecretStore(crypto.randomUUID());
  opened.push(db, secrets);
  const settings = new SettingsRepository(db);
  let ids = 0;
  const deps = {
    settings,
    secrets,
    permissions: {
      request: vi.fn(() => Promise.resolve(true)),
      remove: vi.fn(() => Promise.resolve(true)),
      contains: vi.fn<CalendarDeps['permissions']['contains']>(() => Promise.resolve(true)),
    },
    fetch: vi.fn<CalendarDeps['fetch']>(() => answer()),
    found: vi.fn<CalendarDeps['found']>(() => Promise.resolve(0)),
    now: vi.fn(() => NOW),
    newId: () => `calendar-${String((ids += 1))}`,
  } satisfies CalendarDeps;
  return { deps, settings, secrets, service: calendars(deps) };
}

const at = (address: string) => {
  const url = addressOf(address);
  if (url === undefined) throw new Error(`not an address: ${address}`);
  return url;
};

describe('a calendar’s address', () => {
  it('reads a pasted https or webcal address, and nothing else', () => {
    expect(addressOf(`  ${GOOGLE}\n`)?.href).toBe(GOOGLE);
    expect(addressOf('webcal://calendar.example/feed.ics')?.href).toBe(
      'https://calendar.example/feed.ics',
    );
    expect(addressOf('webcals://calendar.example/feed.ics')?.href).toBe(
      'https://calendar.example/feed.ics',
    );
    expect(addressOf('http://calendar.example/feed.ics')).toBeUndefined();
    expect(addressOf('calendar.google.com/calendar/ical')).toBeUndefined();
    expect(addressOf('Ama’s calendar')).toBeUndefined();
  });

  it('shows its own name and its site, else its site and its address’s end', () => {
    expect(shownOf(at(GOOGLE))).toBe('calendar.google.com … basic.ics');
    expect(shownOf(at('https://calendar.example/'))).toBe('calendar.example');
    expect(shownOf(at(GOOGLE), 'Ama Mensah')).toBe('Ama Mensah\u00a0· calendar.google.com');
    // An escape that isn't whole is shown as it's written.
    expect(shownOf(at('https://calendar.example/a%zz.ics'))).toBe('calendar.example … a%zz.ics');
  });
});

describe('adding a calendar', () => {
  it('asks for its site at the press, keeps its address as a secret and the rest in settings', async () => {
    const { deps, settings, secrets, service } = setUp();
    const adding = service.add(at(GOOGLE));
    // Asked before anything was awaited, while the press still lets the browser ask.
    expect(deps.permissions.request).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
    const added = await adding;

    expect(added).toEqual({
      added: {
        id: 'calendar-1',
        site: 'calendar.google.com',
        shown: 'calendar.google.com … basic.ics',
        addedAt: NOW,
        readAt: NOW,
        missing: false,
        allowed: true,
      },
      found: 0,
    });
    // Its interviews found in what was read, 30 days back to 180 ahead.
    expect(deps.found).toHaveBeenCalledWith(
      'calendar-1',
      expect.objectContaining({ busyOnly: false }),
      NOW - 30 * 86_400_000,
      NOW + 180 * 86_400_000,
    );
    expect(deps.fetch).toHaveBeenCalledWith(
      GOOGLE,
      expect.objectContaining({ credentials: 'omit', cache: 'no-store' }),
    );
    expect(await secrets.get('calendar:calendar-1')).toBe(GOOGLE);
    const kept = await settings.getAll();
    expect(kept.calendars).toHaveLength(1);
    expect(JSON.stringify(kept)).not.toContain('private-k3y');
    expect(await service.list()).toEqual([
      expect.objectContaining({ id: 'calendar-1', missing: false }),
    ]);
  });

  it('adds a calendar whose interviews couldn’t be kept, saying no count', async () => {
    const { deps, service } = setUp();
    deps.found.mockRejectedValue(new Error('IndexedDB closed'));

    const added = await service.add(at(GOOGLE));
    expect(added).toHaveProperty('added.id', 'calendar-1');
    expect(added).not.toHaveProperty('found');
    expect(await service.list()).toHaveLength(1);
  });

  it('reads nothing and keeps nothing when the browser’s prompt is answered no', async () => {
    const { deps, settings, service } = setUp();
    deps.permissions.request.mockResolvedValue(false);

    expect(await service.add(at(GOOGLE))).toEqual({
      problem: 'refused',
      site: 'calendar.google.com',
    });
    expect(deps.fetch).not.toHaveBeenCalled();
    expect(await settings.get('calendars')).toEqual([]);
    expect(deps.permissions.remove).not.toHaveBeenCalled();
  });

  it('says a calendar is added already, without reading it again', async () => {
    const { deps, service } = setUp();
    await service.add(at(GOOGLE));

    expect(await service.add(at(` ${GOOGLE}`))).toEqual({ already: true });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    expect(await service.list()).toHaveLength(1);
  });

  it('says its site wasn’t reached when the fetch fails or the site answers with an error', async () => {
    const lines: unknown[][] = [];
    const restore = setLogSink((_level, message, details) => lines.push([message, ...details]));
    try {
      for (const answer of [
        () => Promise.reject(new TypeError(`Failed to fetch ${GOOGLE}`)),
        () => Promise.resolve(new Response('Not found', { status: 404 })),
      ]) {
        const { deps, settings, secrets, service } = setUp(answer);
        expect(await service.add(at(GOOGLE))).toEqual({
          problem: 'unreached',
          site: 'calendar.google.com',
        });
        expect(await settings.get('calendars')).toEqual([]);
        expect(await secrets.names()).toEqual([]);
        // Asked for to read it, and given back, as no calendar is on it.
        expect(deps.permissions.remove).toHaveBeenCalledWith({
          origins: ['https://calendar.google.com/*'],
        });
      }
    } finally {
      restore();
    }
    // Logged with its cause, the site and the status, and never the address itself.
    const logged = JSON.stringify(lines);
    expect(logged).toContain('Failed to fetch');
    expect(logged).toContain('404');
    expect(logged).not.toContain('private-k3y');
  });

  it('keeps a site’s access where a calendar it couldn’t add shares its site with one kept', async () => {
    let reached = true;
    const { deps, service } = setUp(() =>
      reached
        ? Promise.resolve(new Response(CALENDAR))
        : Promise.reject(new TypeError('Failed to fetch')),
    );
    await service.add(at(GOOGLE));
    reached = false;

    expect(await service.add(at(GOOGLE_TOO))).toHaveProperty('problem', 'unreached');
    expect(deps.permissions.remove).not.toHaveBeenCalled();
  });

  it('says an address isn’t a calendar when it gives a web page', async () => {
    const page = '<!doctype html><title>Sign in</title><form action="/login"></form>';
    const { deps, settings, service } = setUp(() => Promise.resolve(new Response(page)));

    expect(await service.add(at(OUTLOOK))).toEqual({
      problem: 'notCalendar',
      site: 'outlook.office365.com',
    });
    expect(await settings.get('calendars')).toEqual([]);
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://outlook.office365.com/*'],
    });
  });

  it('says a calendar shares only when they’re busy, when that’s all its events say', async () => {
    const busy = calendarOf(['Busy', 'Busy', 'Tentative']);
    const { deps, settings, service } = setUp(() => Promise.resolve(new Response(busy)));

    expect(await service.add(at(OUTLOOK))).toEqual({
      problem: 'busyOnly',
      site: 'outlook.office365.com',
    });
    expect(await settings.get('calendars')).toEqual([]);
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://outlook.office365.com/*'],
    });
  });

  it('adds an empty calendar, as one with no interviews in it yet, by its own name', async () => {
    const named = calendarOf([]).replace('VERSION:2.0', 'VERSION:2.0\r\nX-WR-CALNAME:Ama Mensah');
    const { service } = setUp(() => Promise.resolve(new Response(named)));

    expect(await service.add(at(GOOGLE))).toHaveProperty(
      'added.shown',
      'Ama Mensah\u00a0· calendar.google.com',
    );
  });
});

describe('removing a calendar', () => {
  it('takes its address and row away, and its site’s access once no other calendar is on it', async () => {
    const { deps, secrets, service } = setUp();
    await service.add(at(GOOGLE));
    await service.add(at(GOOGLE_TOO));
    await service.add(at(OUTLOOK));

    const removed = await service.remove('calendar-1');
    expect(removed?.calendar).toMatchObject({ id: 'calendar-1', site: 'calendar.google.com' });
    expect(removed?.address).toBe(GOOGLE);
    expect(await secrets.get('calendar:calendar-1')).toBeUndefined();
    expect(deps.permissions.remove).not.toHaveBeenCalled();

    await service.remove('calendar-2');
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
    expect((await service.list()).map(({ id }) => id)).toEqual(['calendar-3']);
  });

  it('puts a removed calendar back on Undo, asking for its site again at that press', async () => {
    const { deps, secrets, service } = setUp();
    await service.add(at(GOOGLE));
    const removed = await service.remove('calendar-1');
    if (removed === undefined) throw new Error('not removed');
    deps.permissions.request.mockClear();

    const restoring = service.restore(removed);
    expect(deps.permissions.request).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
    expect(await restoring).toBe('back');
    expect(await secrets.get('calendar:calendar-1')).toBe(GOOGLE);
    expect(await service.list()).toEqual([
      expect.objectContaining({ id: 'calendar-1', missing: false }),
    ]);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  it('leaves a removed calendar out when the browser’s prompt on Undo is answered no', async () => {
    const { deps, secrets, service } = setUp();
    await service.add(at(GOOGLE));
    const removed = await service.remove('calendar-1');
    if (removed === undefined) throw new Error('not removed');
    deps.permissions.request.mockResolvedValue(false);

    expect(await service.restore(removed)).toBe('refused');
    expect(await secrets.get('calendar:calendar-1')).toBeUndefined();
    expect(await service.list()).toEqual([]);
  });
});

describe('removing and putting back, where storage fails', () => {
  it('removes a calendar whose address couldn’t be deleted, as it’s never read again', async () => {
    const { deps, service } = setUp();
    await service.add(at(GOOGLE));
    const stuck = calendars({
      ...deps,
      secrets: {
        get: (name) => deps.secrets.get(name),
        set: (name, value) => deps.secrets.set(name, value),
        delete: () => Promise.reject(new Error('IndexedDB closed')),
      },
    });

    expect((await stuck.remove('calendar-1'))?.address).toBe(GOOGLE);
    expect(await stuck.list()).toEqual([]);
  });

  it('gives the site back where Undo’s save fails', async () => {
    const { deps, secrets, service } = setUp();
    await service.add(at(GOOGLE));
    const removed = await service.remove('calendar-1');
    if (removed === undefined) throw new Error('not removed');
    deps.permissions.remove.mockClear();
    const failing = calendars({
      ...deps,
      settings: {
        get: (key) => deps.settings.get(key),
        update: () => Promise.reject(new Error('IndexedDB closed')),
      },
    });

    await expect(failing.restore(removed)).rejects.toThrow('IndexedDB closed');
    expect(await secrets.names()).toEqual([]);
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
  });
});

describe('five calendars at most', () => {
  const addFive = async (service: ReturnType<typeof setUp>['service']) => {
    for (const at of ['a', 'b', 'c', 'd', 'e']) {
      await service.add(new URL(`https://calendar.example/${at}.ics`));
    }
  };

  it('adds no sixth, reading nothing', async () => {
    const { deps, service } = setUp();
    await addFive(service);
    deps.fetch.mockClear();

    expect(await service.add(at(GOOGLE))).toEqual({ full: true });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it('keeps nothing of one added while another page filled the last place', async () => {
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let holding = false;
    const { deps, settings, secrets, service } = setUp(async () => {
      if (holding) await held;
      return new Response(CALENDAR);
    });
    for (const at of ['a', 'b', 'c', 'd']) {
      await service.add(new URL(`https://calendar.example/${at}.ics`));
    }
    holding = true;
    const adding = service.add(at(GOOGLE));
    // Reading it, past the count of those kept.
    await vi.waitFor(() => {
      expect(deps.fetch).toHaveBeenCalledTimes(5);
    });
    await settings.update('calendars', (list) => [
      ...list,
      { id: 'elsewhere', site: 'calendar.example', shown: 'Elsewhere', addedAt: NOW },
    ]);
    answer();

    expect(await adding).toEqual({ full: true });
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
    expect(await settings.get('calendars')).toHaveLength(5);
    expect(await secrets.names()).toHaveLength(4);
  });

  it('leaves no address behind where the calendar can’t be saved', async () => {
    const { deps, secrets } = setUp();
    const service = calendars({
      ...deps,
      settings: {
        get: (key) => deps.settings.get(key),
        update: () => Promise.reject(new Error('IndexedDB closed')),
      },
    });

    await expect(service.add(at(GOOGLE))).rejects.toThrow('IndexedDB closed');
    expect(await secrets.names()).toEqual([]);
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
  });

  it('leaves one removed out where Undo comes after a fifth was added', async () => {
    const { deps, secrets, service } = setUp();
    await service.add(at(GOOGLE));
    const removed = await service.remove('calendar-1');
    if (removed === undefined) throw new Error('not removed');
    await addFive(service);
    deps.permissions.remove.mockClear();

    expect(await service.restore(removed)).toBe('full');
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://calendar.google.com/*'],
    });
    expect(await secrets.get('calendar:calendar-1')).toBeUndefined();
    expect(await service.list()).toHaveLength(5);
  });
});

describe('a calendar on a port', () => {
  it('asks for its site and gives it back as the browser names it, without the port', async () => {
    const { deps, service } = setUp();

    expect(await service.add(at('https://calendar.example:8443/feed.ics'))).toHaveProperty(
      'added.site',
      'calendar.example',
    );
    expect(deps.permissions.request).toHaveBeenCalledWith({
      origins: ['https://calendar.example/*'],
    });
    await service.remove('calendar-1');
    expect(deps.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://calendar.example/*'],
    });
  });
});

describe('a calendar restored from a backup', () => {
  it('is listed as missing its address, which stays on the device it was added on', async () => {
    const { settings, service } = setUp();
    await settings.set('calendars', [
      {
        id: 'from-backup',
        site: 'calendar.google.com',
        shown: 'calendar.google.com … basic.ics',
        addedAt: NOW,
      },
    ]);

    expect(await service.list()).toEqual([
      expect.objectContaining({ id: 'from-backup', missing: true }),
    ]);
  });
});

describe('a calendar whose site’s OK was taken back in the browser’s settings', () => {
  const HOUR = 3_600_000;
  const GOOGLE_SITE = 'https://calendar.google.com/*';

  /** Three calendars, two on Google, whose site the browser no longer allows. */
  async function takenBack() {
    const set = setUp();
    for (const address of [GOOGLE, GOOGLE_TOO, OUTLOOK]) await set.service.add(at(address));
    set.deps.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(!origins.includes(GOOGLE_SITE)),
    );
    return set;
  }

  it('is listed as not allowed, its site checked once however many calendars are on it', async () => {
    const { deps, service } = await takenBack();
    deps.permissions.contains.mockClear();

    expect((await service.list()).map(({ site, allowed }) => [site, allowed])).toEqual([
      ['calendar.google.com', false],
      ['calendar.google.com', false],
      ['outlook.office365.com', true],
    ]);
    expect(deps.permissions.contains).toHaveBeenCalledTimes(2);
  });

  it('is listed as allowed where its site can’t be checked, for the hour’s read to say', async () => {
    const { deps, service } = await takenBack();
    deps.permissions.contains.mockRejectedValue(new Error('Extension context invalidated.'));

    expect((await service.list()).map(({ allowed }) => allowed)).toEqual([true, true, true]);
  });

  it('asks for its site at the press, then reads every calendar on it and no other', async () => {
    const { deps, settings, service } = await takenBack();
    deps.now.mockReturnValue(NOW + HOUR);
    await service.readEach();
    expect((await settings.get('calendars')).map(({ failed }) => failed)).toEqual([
      'refused',
      'refused',
      undefined,
    ]);
    deps.fetch.mockClear();
    deps.permissions.request.mockClear();
    deps.now.mockReturnValue(NOW + 2 * HOUR);
    // The browser's OK, as its prompt gives it.
    deps.permissions.request.mockImplementation(() => {
      deps.permissions.contains.mockResolvedValue(true);
      return Promise.resolve(true);
    });

    const allowing = service.allow('calendar.google.com');
    // Asked before anything was awaited, while the press still lets the browser ask.
    expect(deps.permissions.request).toHaveBeenCalledWith({ origins: [GOOGLE_SITE] });
    expect(await allowing).toBe(true);

    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([GOOGLE, GOOGLE_TOO]);
    const rows = await settings.get('calendars');
    expect(rows.map(({ readAt }) => readAt)).toEqual([NOW + 2 * HOUR, NOW + 2 * HOUR, NOW + HOUR]);
    expect(rows.map((row) => 'failed' in row)).toEqual([false, false, false]);
    expect((await service.list()).map(({ allowed }) => allowed)).toEqual([true, true, true]);
  });

  it('reads nothing where the browser’s prompt is answered no', async () => {
    const { deps, settings, service } = await takenBack();
    deps.fetch.mockClear();
    deps.permissions.request.mockResolvedValue(false);

    expect(await service.allow('calendar.google.com')).toBe(false);

    expect(deps.fetch).not.toHaveBeenCalled();
    expect((await settings.get('calendars')).map(({ readAt }) => readAt)).toEqual([NOW, NOW, NOW]);
  });
});

describe('reading each calendar again, every hour', () => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;

  it('keeps what it finds and when, says why one failed, and puts the time back once it works', async () => {
    let answer = () => Promise.resolve(new Response(CALENDAR));
    const { deps, settings, service } = setUp(() => answer());
    await service.add(at(GOOGLE));
    deps.found.mockClear();
    deps.now.mockReturnValue(NOW + HOUR);
    answer = () => Promise.resolve(new Response('Not found', { status: 404 }));

    await service.readEach();

    expect(await settings.get('calendars')).toEqual([
      expect.objectContaining({ id: 'calendar-1', readAt: NOW, failed: 'unreached' }),
    ]);
    expect(deps.found).not.toHaveBeenCalled();
    deps.now.mockReturnValue(NOW + 2 * HOUR);
    answer = () => Promise.resolve(new Response(CALENDAR));

    await service.readEach();

    const [row] = await settings.get('calendars');
    expect(row).toEqual(expect.objectContaining({ readAt: NOW + 2 * HOUR }));
    expect(row).not.toHaveProperty('failed');
    expect(deps.found).toHaveBeenCalledWith(
      'calendar-1',
      expect.objectContaining({ events: expect.any(Array) as unknown }),
      NOW + 2 * HOUR - 30 * DAY,
      NOW + 2 * HOUR + 180 * DAY,
    );
  });

  it('says its site’s OK was taken back without asking it, and that one is no longer a calendar or busy only', async () => {
    let answer = () => Promise.resolve(new Response(CALENDAR));
    const { deps, settings, service } = setUp(() => answer());
    await service.add(at(GOOGLE));
    await service.add(at(OUTLOOK));
    deps.fetch.mockClear();
    deps.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(!origins.includes('https://calendar.google.com/*')),
    );
    answer = () => Promise.resolve(new Response('<!doctype html><title>Sign in</title>'));

    await service.readEach();

    expect((await settings.get('calendars')).map(({ failed }) => failed)).toEqual([
      'refused',
      'notCalendar',
    ]);
    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([OUTLOOK]);
    answer = () => Promise.resolve(new Response(calendarOf(['Busy', 'Tentative'])));

    await service.readEach();

    expect((await settings.get('calendars')).map(({ failed }) => failed)).toEqual([
      'refused',
      'busyOnly',
    ]);
  });

  it('reads only those not read within the time asked, as the Interviews page asks as it opens', async () => {
    const MINUTE = 60_000;
    const { deps, settings, service } = setUp();
    await service.add(at(GOOGLE));
    await service.add(at(OUTLOOK));
    // The Outlook one last read ten minutes and a second ago, by the hour's read.
    await settings.update('calendars', (list) =>
      list.map((each) =>
        each.site === 'outlook.office365.com' ? { ...each, readAt: NOW - 9 * MINUTE - 1000 } : each,
      ),
    );
    deps.now.mockReturnValue(NOW + MINUTE);
    deps.fetch.mockClear();

    await service.readEach(10 * MINUTE);

    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([OUTLOOK]);
    expect((await settings.get('calendars')).map(({ readAt }) => readAt)).toEqual([
      NOW,
      NOW + MINUTE,
    ]);
  });

  it('reads one whose last read is ahead of now, the clock set back since, hourly or as the page opens', async () => {
    const MINUTE = 60_000;
    const { deps, settings, service } = setUp();
    await service.add(at(GOOGLE));
    deps.now.mockReturnValue(NOW - HOUR);
    deps.fetch.mockClear();

    await service.readEach();

    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([GOOGLE]);
    await settings.update('calendars', (list) =>
      list.map((each) => ({ ...each, readAt: NOW + MINUTE })),
    );
    deps.fetch.mockClear();

    await service.readEach(10 * MINUTE);

    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([GOOGLE]);
  });

  it('leaves out one whose address is on another device, and doesn’t put back one removed as it’s read', async () => {
    // Removed while its file is fetched.
    const removing: (() => Promise<unknown>)[] = [];
    const { deps, settings, secrets, service } = setUp(async () => {
      for (const each of removing.splice(0)) await each();
      return new Response(CALENDAR);
    });
    await service.add(at(GOOGLE));
    await service.add(at(GOOGLE_TOO));
    await secrets.delete('calendar:calendar-1');
    deps.fetch.mockClear();
    removing.push(() => service.remove('calendar-2'));

    await service.readEach();

    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([GOOGLE_TOO]);
    expect(await settings.get('calendars')).toEqual([
      expect.objectContaining({ id: 'calendar-1', readAt: NOW }),
    ]);
  });

  it('reads the next where one’s interviews can’t be kept, logging why, and never its address', async () => {
    const { deps, settings, service } = setUp();
    await service.add(at(GOOGLE));
    await service.add(at(GOOGLE_TOO));
    deps.now.mockReturnValue(NOW + HOUR);
    deps.found.mockRejectedValueOnce(new Error('The database closed'));
    const lines: unknown[][] = [];
    const restore = setLogSink((level, message, details) => {
      lines.push([level, message, ...details]);
    });

    await service.readEach().finally(restore);

    expect((await settings.get('calendars')).map(({ readAt }) => readAt)).toEqual([
      NOW,
      NOW + HOUR,
    ]);
    const logged = JSON.stringify(lines);
    expect(logged).toContain('a calendar’s read was given up');
    expect(logged).toContain('The database closed');
    expect(logged).not.toContain('private-k3y');
  });
});
