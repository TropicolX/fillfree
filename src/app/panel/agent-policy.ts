import type { Policy } from '../../agent/policy';
import type { SettingsRepository } from '../../storage/settings';
import type { RecordsRepository } from '../../tracker/records-repository';

/*
 * The agent's policy for a run, as the person set it (SPEC 4.9): how far it goes by
 * itself, its daily cap, and how many it has sent by itself today, from the tracker's records.
 */

/** The start of the person's day, on their clock. */
export const startOfDay = (at: Date) =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();

/** The policy a run starting now goes by. */
export async function agentPolicy(
  settings: Pick<SettingsRepository, 'get'>,
  records: Pick<RecordsRepository, 'sentByAgentSince'>,
  now: Date = new Date(),
): Promise<Policy> {
  const [mode, dailyCap, sentToday] = await Promise.all([
    settings.get('agentMode'),
    settings.get('agentDailyCap'),
    records.sentByAgentSince(startOfDay(now)),
  ]);
  return { mode, dailyCap, sentToday };
}
