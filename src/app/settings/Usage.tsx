import { useEffect, useId, useState } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import type { ProviderErrorKind } from '../../ai/errors';
import {
  KEEP_MS,
  type ApplicationUsage,
  type ConnectionUsage,
  type UsageEntry,
  type UsageLog,
} from '../../ai/usage-log';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { applicationName } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { useGlide } from '../../ui/components/Glide';
import { keptWhole } from '../../ui/components/Whole';
import { connectionName, removedName } from './connection-name';
import styles from './usage.module.css';
import { asOne, DOT } from '../../lib/text';
import { writtenIn } from '../../lib/written-in';
import { SettingsSection } from './SettingsSection';

/** What went wrong with a request, in a few plain words. */
const WENT: Readonly<Record<ProviderErrorKind, string>> = {
  auth: 'The key or sign-in was refused',
  'rate-limit': 'Too many requests just then',
  quota: 'Out of allowance',
  overloaded: 'The AI was busy',
  network: 'Couldn’t reach it',
  timeout: 'Took too long',
  cancelled: 'Stopped',
  'bad-request': 'The request was turned down',
  'model-not-found': 'The model wasn’t found',
  refused: 'The AI declined',
  'invalid-output': 'Its answer couldn’t be used',
  'too-large': 'Too much text for the model',
  unavailable: 'Couldn’t run here',
};

/** What each task did, said to the person; a task with no words here is shown as the log names it. */
const DID: Readonly<Record<string, string>> = {
  apply: 'Worked on an application',
  'fill resume gaps': 'Filled in what your resume left unclear',
  'write what they want next': 'Wrote what you’re looking for next',
};

/** "Wrote what you’re looking for next", or the log's own name for a task, capitalised. */
export const taskWords = (task: string): string =>
  DID[task] ?? `${task.charAt(0).toUpperCase()}${task.slice(1)}`;

/** "1 request", "14 requests". */
export const requestsWords = (count: number): string =>
  count === 1 ? '1 request' : `${String(count)} requests`;

/** When a request was made: the time if it was today, the day and the time if before. */
export function whenWords(at: number, now: number, locale = writtenIn()): string {
  const then = new Date(at);
  // Each said as one, so a line never ends inside the day or the time.
  const time = asOne(then.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }));
  if (then.toDateString() === new Date(now).toDateString()) return time;
  return `${asOne(then.toLocaleDateString(locale, { day: 'numeric', month: 'short' }))}, ${time}`;
}

/** How many of the latest requests show before "Show all". */
const FIRST = 8;

interface Shown {
  totals: readonly ConnectionUsage[];
  /** The applications the agent asked for, the one worked on last first. */
  applications: readonly ApplicationUsage[];
  recent: readonly UsageEntry[];
  /** The connections there are now, to name each by; one that's gone is named by its kind. */
  connected: readonly Connection[];
}

/**
 * Settings' "Usage" (SPEC 3: a local usage log for each provider): how many times fillfree asked
 * each AI for something over the 90 days the log keeps, how many of those didn't go through, and
 * the latest of them, each with when, what it was for, and what went wrong if it did. Nothing of
 * what was sent is kept or shown. It's there once there's an AI to ask, or something was asked of
 * one (DESIGN 7, "Settings in parts").
 */
export function Usage({
  usage,
  connections,
  now = Date.now,
  locale,
}: {
  usage: Pick<UsageLog, 'summary' | 'recent' | 'applications'>;
  connections: Pick<Connections, 'list'>;
  /** The time now; fixed in tests. */
  now?: () => number;
  /** For times and dates; the browser's own unless a test sets it. */
  locale?: string;
}) {
  const id = useId();
  const [loaded, setLoaded] = useState<Shown | 'failed'>();
  const [all, setAll] = useState(false);
  useEffect(() => {
    let open = true;
    // The same 90 days for both: the log forgets older requests only as it records a new one.
    const since = now() - KEEP_MS;
    Promise.all([
      usage.summary(since),
      usage.applications(since),
      usage.recent(since),
      connections.list(),
    ]).then(
      ([totals, applications, recent, connected]) => {
        if (open) setLoaded({ totals, applications, recent, connected });
      },
      () => {
        if (open) setLoaded('failed');
      },
    );
    return () => {
      open = false;
    };
  }, [usage, connections, now]);
  useGlide();
  const shown = typeof loaded === 'object' ? loaded : undefined;
  const nameOf = (connectionId: string, kind: Connection['kind']) => {
    const connection = shown?.connected.find(({ id: known }) => known === connectionId);
    return connection === undefined ? removedName(connectionId, kind) : connectionName(connection);
  };
  // With no AI, and nothing asked of one that's gone, there's nothing for it to be about.
  if (
    loaded === undefined ||
    (loaded !== 'failed' && loaded.connected.length === 0 && loaded.recent.length === 0)
  ) {
    return null;
  }
  // The log can hold more than the latest it lists.
  const kept = shown?.totals.reduce((sum, { requests }) => sum + requests, 0) ?? 0;
  return (
    <SettingsSection
      id={`${id}-title`}
      title="Usage"
      lead="What fillfree asked your AI to do in the last 90 days. The list is kept on this computer, and none of what was sent is in it."
    >
      {loaded === 'failed' && (
        <Failure error={ERRORS.usageRead} step="settings" className={styles['none']} />
      )}
      {shown !== undefined &&
        (shown.recent.length === 0 ? (
          <p className={styles['none']}>
            Nothing yet. Each time fillfree asks your AI for something, it’s listed here.
          </p>
        ) : (
          <>
            <div className={styles['counts']}>
              <ul className={styles['totals']} aria-label="Requests to each AI">
                {shown.totals.map(({ connectionId, kind, requests, failures }) => {
                  const failed = Object.values(failures).reduce((sum, count) => sum + count, 0);
                  return (
                    <li key={connectionId} className={styles['total']}>
                      <span className={styles['name']}>{nameOf(connectionId, kind)}</span>
                      <span className={styles['count']}>
                        {requestsWords(requests)}
                        {failed > 0 && `, ${String(failed)} didn’t go through`}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {shown.applications.length > 0 && (
                <>
                  <h3 id={`${id}-applications`} className={styles['subTitle']}>
                    Applications fillfree worked on
                  </h3>
                  <ul className={styles['totals']} aria-labelledby={`${id}-applications`}>
                    {shown.applications.map(({ address, title, requests }) => (
                      <li key={address} className={styles['total']}>
                        <span className={styles['name']}>
                          {applicationName({ title, address })}
                        </span>
                        <span className={styles['count']}>{requestsWords(requests)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <ul data-glide data-opens className={styles['list']} aria-label="Latest requests">
              {(all ? shown.recent : shown.recent.slice(0, FIRST)).map((entry) => (
                <li key={entry.seq} data-glide data-fades-out className={styles['row']}>
                  <span className={styles['when']}>{whenWords(entry.at, now(), locale)}</span>
                  <span className={styles['what']}>{taskWords(entry.task)}</span>
                  <span className={styles['detail']}>
                    {nameOf(entry.connectionId, entry.kind)}
                    {DOT}
                    <span
                      className={styles['went']}
                      data-outcome={entry.outcome === 'ok' ? 'ok' : 'failed'}
                    >
                      {entry.outcome === 'ok' ? 'Answered' : keptWhole(WENT[entry.outcome])}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {all && kept > shown.recent.length && (
              <p data-glide data-fades-out className={styles['kept']}>
                These are the latest {shown.recent.length} of {kept}.
              </p>
            )}
            {shown.recent.length > FIRST && (
              // One button that stays where it is, so the keyboard's place stays with it.
              <div data-glide className={styles['more']}>
                <Button
                  variant="link"
                  onPress={() => {
                    setAll(!all);
                  }}
                >
                  {all
                    ? 'Show fewer'
                    : kept > shown.recent.length
                      ? `Show the latest ${String(shown.recent.length)}`
                      : `Show all ${String(shown.recent.length)}`}
                </Button>
              </div>
            )}
          </>
        ))}
    </SettingsSection>
  );
}
