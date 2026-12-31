import { allowancesToday, hasAllowance, type AllowanceSources } from '../../ai/allowance';
import { isFree } from '../../ai/spent';
import type { UsageLog } from '../../ai/usage-log';
import { connectionNameInSentence } from '../settings/connection-name';
import type { AllowanceToday } from './allowance-words';

/** How far back the requests an application takes are averaged. */
const AVERAGE_OVER = 30 * 24 * 60 * 60 * 1000;

export interface AllowanceTodaySources extends AllowanceSources {
  usage: Pick<UsageLog, 'summary' | 'applications'>;
}

/**
 * Today's free allowance for the agent's queue (SPEC 4.9's "Show what's left"): each free AI it
 * can run on, a strong model that answers in a fixed shape as its route asks, named as Settings
 * names it, with what's left of it; and the requests an application has taken on average over
 * the last 30 days, where any has been worked on. None, where it can run on an AI on the
 * person's own computer, which no allowance limits.
 */
export async function allowanceToday(sources: AllowanceTodaySources): Promise<AllowanceToday> {
  const now = sources.now ?? Date.now();
  const [allowances, list, applications] = await Promise.all([
    allowancesToday({ ...sources, now }),
    sources.connections.connected(),
    sources.usage.applications(now - AVERAGE_OVER),
  ]);
  const drivers = list.filter(({ capabilities }) => capabilities.strong && capabilities.structured);
  // Where the agent can run on an AI on the person's computer, no allowance limits the queue: it
  // goes on there once the others are used up, so there's nothing to say.
  if (
    drivers.some((each) => isFree({ id: each.id, ref: { kind: each.kind } }) && !hasAllowance(each))
  ) {
    return { allowances: [] };
  }
  const drives = new Map(drivers.map((connection) => [connection.id, connection]));
  const named = allowances.flatMap((allowance) => {
    const connection = drives.get(allowance.id);
    return connection === undefined
      ? []
      : [{ ...allowance, name: connectionNameInSentence(connection) }];
  });
  const worked = applications.filter(({ requests }) => requests > 0);
  const average =
    worked.length === 0
      ? undefined
      : worked.reduce((sum, { requests }) => sum + requests, 0) / worked.length;
  return { allowances: named, ...(average === undefined ? {} : { average }) };
}
