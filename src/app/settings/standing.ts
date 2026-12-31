import type { Mode } from '../../agent/policy';
import type { Connections } from '../../ai/connections';
import { logger } from '../../lib/logger';
import type { SettingsRepository } from '../../storage/settings';
import type { TotalsSwitch } from '../../totals/switch';
import { placesSeen } from '../feed/board-for';
import { live, type Live } from '../live';
import { connectionName } from './connection-name';

/*
 * How each part of Settings stands now, for its tile's one line (DESIGN 7, "Settings in parts"):
 * kept read, so it changes as the setting does. Each is read on its own, so one that can't be
 * leaves the rest, and undefined until it is.
 */

/** The AI fillfree uses, by name; or that every one of theirs is signed out, or there's none. */
export type AiStanding = { is: 'in-use'; name: string } | { is: 'signed-out' } | { is: 'none' };

export interface Standing {
  readonly ai: Live<AiStanding | undefined>;
  /** How far fillfree goes with an application. */
  readonly mode: Live<Mode | undefined>;
  /** The places whose jobs they see on the job board, and how many employers' boards the feed reads. */
  readonly jobs: Live<{ places: readonly string[]; employers: number } | undefined>;
  /** Whether the anonymous totals are sent. */
  readonly totals: Live<boolean | undefined>;
}

/** Firefox's permission for the totals, read, and followed as it's given or taken away. */
function followed({ read }: TotalsSwitch, watch: NonNullable<TotalsSwitch['watch']>) {
  let on: boolean | undefined;
  return {
    value: () => on,
    subscribe: (listener: () => void) => {
      let over = false;
      const now = (next: boolean) => {
        if (over) return;
        on = next;
        listener();
      };
      const stop = watch(now);
      read().then(now, (error: unknown) => {
        logger.warn('Settings: whether the totals are on wasn’t read for its tile', error);
      });
      return () => {
        over = true;
        stop();
      };
    },
  };
}

export const standingOf = ({
  connections,
  settings,
  totals,
}: {
  connections: Pick<Connections, 'list' | 'default'>;
  settings: Pick<SettingsRepository, 'get'>;
  totals: TotalsSwitch;
}): Standing => ({
  ai: live(async () => {
    const [all, used] = await Promise.all([connections.list(), connections.default()]);
    if (used !== undefined) return { is: 'in-use', name: connectionName(used) };
    return { is: all.length > 0 ? 'signed-out' : 'none' };
  }, undefined),
  mode: live(() => settings.get('agentMode'), undefined),
  jobs: live(async () => {
    const [places, employers] = await Promise.all([
      placesSeen(settings),
      settings.get('feedEmployers'),
    ]);
    return { places, employers: employers.length };
  }, undefined),
  totals:
    totals.watch === undefined
      ? live(() => totals.read(), undefined)
      : followed(totals, totals.watch),
});
