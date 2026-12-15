import { logger } from '../lib/logger';
import { registerSecret } from '../lib/redact';
import { sitePattern } from '../permissions/access';
import type { SecretStore } from '../secrets/secret-store';
import type { SettingsRepository } from '../storage/settings';
import type { FindInterviews } from './find';
import { readCalendar, type CalendarRead } from './ical';
import { MOST_CALENDARS, type CalendarProblem, type CalendarSetting } from './setting';
import { DOT } from '../lib/text';

/*
 * The calendars fillfree reads interviews from (SPEC 4.12; DESIGN 7, "Interviews"), each by its
 * private iCal address. The address opens the whole calendar to anyone who has it, so it's kept
 * as a key is, in the secret store: never exported, never logged. Settings keep the rest, and
 * only from the address's site, asked for at the press that adds it.
 */

const DAY = 86_400_000;
/** How far back and ahead a read looks. */
export const READ_BACK = 30 * DAY;
export const READ_AHEAD = 180 * DAY;
/** How long a read waits for the calendar's site. */
const READ_TAKES_AT_MOST = 30_000;

/** Why a calendar wasn't added. */
export type { CalendarProblem };

/**
 * A calendar as its row shows it: `missing` where its address isn't on this device, and not
 * `allowed` where the browser's OK for its site was taken back in its settings (SPEC 2.7).
 */
export type CalendarShown = CalendarSetting & { missing: boolean; allowed: boolean };

export type Added =
  /** `found`: how many interviews it has for applications on the board, where they were kept. */
  | { added: CalendarShown; found?: number }
  | { already: true }
  /** Five are kept already: another of fillfree's pages may have added one meanwhile. */
  | { full: true }
  | { problem: CalendarProblem; site: string };

/** How Undo went: put back, its site refused, or five kept already. */
export type Restored = 'back' | 'refused' | 'full';

/** A calendar removed, for Undo to put back. */
export interface Removed {
  calendar: CalendarSetting;
  address?: string | undefined;
}

export interface Calendars {
  list: () => Promise<CalendarShown[]>;
  /**
   * Adds the calendar at an address (`addressOf`): asks for its site, reads it and keeps it. Call
   * it straight from the press, before any `await`: browsers only show their prompt then.
   */
  add: (address: URL) => Promise<Added>;
  /** Takes a calendar away, and its site's access where no other calendar is on it. */
  remove: (id: string) => Promise<Removed | undefined>;
  /** Puts a removed calendar back, asking for its site again first: call it from a press. */
  restore: (removed: Removed) => Promise<Restored>;
  /**
   * Asks for a site whose OK was taken back in the browser's settings, then reads each calendar
   * on it again: false where the browser's prompt said no, and nothing was read. Call it straight
   * from the press, as `add`.
   */
  allow: (site: string) => Promise<boolean>;
}

/** The background's hourly read of them, and the Interviews page's as it opens. */
export interface CalendarReads {
  /**
   * Reads each calendar whose address is on this device, one at a time, as at its press, keeping
   * what it finds; each row keeps when it was read, or why it couldn't be. One read within the
   * last `readWithin` milliseconds is left as it is.
   */
  readEach: (readWithin?: number) => Promise<void>;
}

export interface CalendarDeps {
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  secrets: Pick<SecretStore, 'get' | 'set' | 'delete'>;
  permissions: {
    request(permissions: { origins: string[] }): Promise<boolean>;
    remove(permissions: { origins: string[] }): Promise<boolean>;
    contains(permissions: { origins: string[] }): Promise<boolean>;
  };
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Finds and keeps the interviews in a calendar's read. */
  found: FindInterviews;
  now: () => number;
  newId: () => string;
}

/**
 * The address a person pasted, as fillfree reads it: an https address, a webcal one as https,
 * as calendars that offer one serve it over https. None where it isn't a web address.
 */
export function addressOf(typed: string): URL | undefined {
  const text = typed.trim().replace(/^webcals?:\/\//iu, 'https://');
  if (!URL.canParse(text)) return undefined;
  const url = new URL(text);
  return url.protocol === 'https:' && url.hostname !== '' ? url : undefined;
}

/**
 * A calendar's row words: its own name and its site, "Ama Mensah · calendar.google.com", as two of
 * Google's addresses end alike; else its site and its address's end.
 */
export function shownOf(address: URL, name?: string): string {
  if (name !== undefined) return `${name.slice(0, 200)}${DOT}${address.host}`;
  const end = address.pathname
    .split('/')
    .filter((part) => part !== '')
    .at(-1);
  return end === undefined ? address.host : `${address.host} … ${decoded(end)}`;
}

/** A path's part as it reads, or as it's written where its escapes aren't whole ("%zz"). */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

const secretName = (id: string) => `calendar:${id}`;

/** Thrown inside a settings change to keep nothing: five calendars are kept already. */
class Full extends Error {}

export function calendars(deps: CalendarDeps): Calendars & CalendarReads {
  const { settings, secrets, permissions } = deps;

  /** What the calendar at an address says now, or why it can't be read. */
  async function readAt(
    address: URL,
    from: number,
    to: number,
  ): Promise<CalendarRead | CalendarProblem> {
    const response = await deps
      .fetch(address.href, {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(READ_TAKES_AT_MOST),
      })
      .catch((error: unknown) => {
        logger.warn('Calendars: a calendar’s site couldn’t be reached', address.host, error);
        return undefined;
      });
    if (response === undefined) return 'unreached';
    if (!response.ok) {
      logger.warn('Calendars: a calendar’s site answered', address.host, response.status);
      return 'unreached';
    }
    const read = readCalendar(await response.text(), from, to);
    if (read === undefined) {
      logger.warn(
        'Calendars: an address wasn’t a calendar',
        address.host,
        response.headers.get('content-type'),
      );
      return 'notCalendar';
    }
    return read.busyOnly ? 'busyOnly' : read;
  }

  /**
   * Keeps a calendar, and its address where it has one, unless five are kept already. Where it
   * isn't kept, its address isn't either.
   */
  async function keep(calendar: CalendarSetting, address: string | undefined): Promise<boolean> {
    if (address !== undefined) await secrets.set(secretName(calendar.id), address);
    try {
      await settings.update('calendars', (list) => {
        if (list.some((each) => each.id === calendar.id)) return list;
        if (list.length >= MOST_CALENDARS) throw new Full();
        return [...list, calendar];
      });
      return true;
    } catch (error) {
      if (address !== undefined) await secrets.delete(secretName(calendar.id));
      if (error instanceof Full) return false;
      throw error;
    }
  }

  /**
   * Gives back a site's access, asked for to add or put back a calendar, where no calendar kept is
   * on it: one removed, or one asked for and then not kept.
   */
  async function giveBack(site: string): Promise<void> {
    const kept = await settings.get('calendars');
    if (kept.some((each) => each.site === site)) return;
    await permissions.remove({ origins: [`https://${site}/*`] }).catch((error: unknown) => {
      logger.warn('Calendars: a site no calendar is on was kept', site, error);
    });
  }

  /** A calendar site's access as the browser's settings have it now. */
  const allowedOn = (site: string) => permissions.contains({ origins: [`https://${site}/*`] });

  /** Reads a calendar kept, as the hour's read does, and keeps how it went on its row. */
  async function readAgain(calendar: CalendarSetting, address: string): Promise<void> {
    registerSecret(address);
    const now = deps.now();
    const [from, to] = [now - READ_BACK, now + READ_AHEAD];
    // Its site's access can be taken back in the browser's settings: then it can't be fetched.
    const allowed = await allowedOn(calendar.site);
    const read = allowed ? await readAt(new URL(address), from, to) : 'refused';
    if (typeof read === 'string') {
      logger.warn('Calendars: a calendar couldn’t be read again', calendar.site, read);
    } else {
      await deps.found(calendar.id, read, from, to);
    }
    // As it is now: one removed meanwhile stays removed.
    await settings.update('calendars', (list) =>
      list.map((each) => {
        if (each.id !== calendar.id) return each;
        if (typeof read === 'string') return { ...each, failed: read };
        const { failed: _failed, ...rest } = each;
        return { ...rest, readAt: now };
      }),
    );
  }

  /** What adding a calendar its site allowed comes to. */
  async function addAllowed(address: URL, site: string): Promise<Added> {
    const kept = await settings.get('calendars');
    const addresses = await Promise.all(kept.map(({ id }) => secrets.get(secretName(id))));
    if (addresses.includes(address.href)) return { already: true };
    if (kept.length >= MOST_CALENDARS) return { full: true };
    const now = deps.now();
    const [from, to] = [now - READ_BACK, now + READ_AHEAD];
    const read = await readAt(address, from, to);
    if (typeof read === 'string') return { problem: read, site };
    const calendar: CalendarSetting = {
      id: deps.newId(),
      site,
      shown: shownOf(address, read.name),
      addedAt: now,
      readAt: now,
    };
    if (!(await keep(calendar, address.href))) return { full: true };
    // Added, whatever comes of its interviews: the next read finds them again.
    const found = await deps.found(calendar.id, read, from, to).catch((error: unknown) => {
      logger.warn('Calendars: an added calendar’s interviews weren’t kept', error);
      return undefined;
    });
    return {
      added: { ...calendar, missing: false, allowed: true },
      ...(found === undefined ? {} : { found }),
    };
  }

  /** Reads a calendar kept again where its address is on this device; a failure is logged. */
  async function readKept(calendar: CalendarSetting): Promise<void> {
    try {
      const address = await secrets.get(secretName(calendar.id));
      // Restored from a backup: its address is on the device it was added on.
      if (address !== undefined) await readAgain(calendar, address);
    } catch (error) {
      logger.warn('Calendars: a calendar’s read was given up', calendar.site, error);
    }
  }

  return {
    async readEach(readWithin = 0) {
      const now = deps.now();
      for (const calendar of await settings.get('calendars')) {
        // A read "ahead" of now (the clock set back since) is as old as can be: read it.
        const age = calendar.readAt === undefined ? Infinity : now - calendar.readAt;
        if (age >= 0 && age < readWithin) continue;
        await readKept(calendar);
      }
    },

    async list() {
      const kept = await settings.get('calendars');
      const addresses = await Promise.all(kept.map(({ id }) => secrets.get(secretName(id))));
      // Each site once. One that can't be checked is taken as allowed: the hour's read says.
      const sites = [...new Set(kept.map(({ site }) => site))];
      const allowed = await Promise.all(sites.map((site) => allowedOn(site).catch(() => true)));
      const taken = new Set(sites.filter((_site, at) => allowed[at] === false));
      return kept.map((calendar, at) => ({
        ...calendar,
        missing: addresses[at] === undefined,
        allowed: !taken.has(calendar.site),
      }));
    },

    allow(site) {
      const asked = permissions.request({ origins: [`https://${site}/*`] });
      return (async () => {
        if (!(await asked)) return false;
        for (const calendar of await settings.get('calendars')) {
          if (calendar.site === site) await readKept(calendar);
        }
        return true;
      })();
    },

    add(address) {
      // The address is a key to their calendar: from here on, no log line shows it.
      registerSecret(address.href);
      // As the browser's access names it: without a port.
      const site = address.hostname;
      const asked = permissions.request({ origins: [sitePattern(address.href)] });
      return (async (): Promise<Added> => {
        if (!(await asked)) return { problem: 'refused', site };
        try {
          const added = await addAllowed(address, site);
          if (!('added' in added)) await giveBack(site);
          return added;
        } catch (error) {
          await giveBack(site);
          throw error;
        }
      })();
    },

    async remove(id) {
      const address = await secrets.get(secretName(id));
      let calendar: CalendarSetting | undefined;
      await settings.update('calendars', (list) => {
        calendar = list.find((each) => each.id === id);
        return list.filter((each) => each.id !== id);
      });
      // It's gone from the list: an address left behind is never read, and goes with a wipe.
      await secrets.delete(secretName(id)).catch((error: unknown) => {
        logger.warn('Calendars: a removed calendar’s address was kept', error);
      });
      if (calendar === undefined) return undefined;
      await giveBack(calendar.site);
      return { calendar, address };
    },

    restore({ calendar, address }) {
      const asked =
        address === undefined
          ? Promise.resolve(true)
          : permissions.request({ origins: [`https://${calendar.site}/*`] });
      return (async (): Promise<Restored> => {
        if (!(await asked)) return 'refused';
        try {
          if (await keep(calendar, address)) return 'back';
        } catch (error) {
          if (address !== undefined) await giveBack(calendar.site);
          throw error;
        }
        if (address !== undefined) await giveBack(calendar.site);
        return 'full';
      })();
    },
  };
}
