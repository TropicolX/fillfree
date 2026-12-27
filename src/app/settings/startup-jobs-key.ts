import { tryStartupJobsKey } from '../../boards/startup-jobs';
import {
  forgetRefusal,
  STARTUP_JOBS_KEY,
  startupJobsHere,
  startupJobsRefused,
} from '../../job-board/startup-jobs';
import { logger } from '../../lib/logger';
import type { SecretStore } from '../../secrets/secret-store';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';
import { live, type Live } from '../live';

/*
 * A person's own key for Startup Jobs, which brings all of its last two weeks and each job's
 * posting (DESIGN 7, "The job board on the Jobs page"). It's kept as an AI's key is, and sent to
 * Startup Jobs alone.
 */

/** Their key as it stands, and what's here from Startup Jobs. */
export interface StartupJobsNow {
  key: 'none' | 'kept' | 'refused';
  /** Whether they've chosen a country its jobs are read for. */
  isRead: boolean;
  jobs: number;
  /** Whether a country they chose is still to be read whole. */
  coming: boolean;
}

export interface StartupJobsKey {
  now: Live<StartupJobsNow | undefined>;
  /** Keeps a key once Startup Jobs has taken it, and has its jobs read. */
  keep: (key: string) => Promise<'kept' | 'refused' | 'unreached'>;
  /** Forgets their key, and gives what puts it back. */
  remove: () => Promise<() => Promise<void>>;
}

export function startupJobsKey({
  db,
  settings,
  secrets,
  ask,
  send = fetch,
}: {
  db: AppDb;
  settings: Pick<SettingsRepository, 'get'>;
  secrets: Pick<SecretStore, 'get' | 'set' | 'delete'>;
  /** Has the background read what's wanted now. */
  ask: () => Promise<unknown>;
  send?: typeof fetch;
}): StartupJobsKey {
  const put = async (key: string) => {
    await secrets.set(STARTUP_JOBS_KEY, key);
    await forgetRefusal(db);
    // Reading takes minutes, and an alarm does it later anyway.
    void ask().catch((error: unknown) => {
      logger.warn('Settings: the background wasn’t asked for Startup Jobs’ jobs', error);
    });
  };
  return {
    now: live<StartupJobsNow | undefined>(async () => {
      const [key, refused, places] = await Promise.all([
        secrets.get(STARTUP_JOBS_KEY),
        startupJobsRefused(db),
        settings.get('boardPlaces'),
      ]);
      const stands = key === undefined ? 'none' : refused ? 'refused' : 'kept';
      return { key: stands, ...(await startupJobsHere(db, places ?? [])) };
    }, undefined),
    async keep(key) {
      // What no key has, such as a space inside it, can't be sent.
      const status = /^[!-~]+$/.test(key) ? await tryStartupJobsKey(key, send) : 401;
      if (status === 401 || status === 403) return 'refused';
      if (status !== 200) {
        logger.warn('Settings: a key for Startup Jobs couldn’t be tried', `HTTP ${String(status)}`);
        return 'unreached';
      }
      await put(key);
      return 'kept';
    },
    async remove() {
      const key = await secrets.get(STARTUP_JOBS_KEY);
      await secrets.delete(STARTUP_JOBS_KEY);
      return async () => {
        if (key !== undefined) await put(key);
      };
    },
  };
}
