import { useEffect, useId, useRef, useState } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { sitesOf } from '../../ai/sites';
import { ERRORS, NAMED_ERRORS, named } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { EVERY_SITE } from '../../permissions/every-site';
import { REQUIRED_HOSTS } from '../../permissions/hosts';
import type { SitesInUse } from '../../permissions/sites-in-use';
import { Button } from '../../ui/components/Button';
import { useGlide } from '../../ui/components/Glide';
import { Address } from '../../ui/components/Whole';
import { capitalized } from '../../lib/text';
import shell from '../shell.module.css';
import { connectionNameInSentence } from './connection-name';
import { isEverySite, siteName } from './site-words';
import styles from './sites.module.css';
import ways from '../../ui/components/row-ways.module.css';
import { SettingsSection } from './SettingsSection';

/*
 * Settings' "Sites fillfree may use" (SPEC 2.5, "explain why in the UI"): the sites
 * the person allowed since install, each with the AI that uses it where one does, and "Remove";
 * then the sites it came with: any turned off in the browser's settings, each with "Allow again",
 * and on a press all of them, each with what it's for. It follows the browser's list as it
 * changes.
 */

interface Read {
  granted: ReadonlySet<string>;
  connections: readonly Connection[];
}

/** What the section has said of the last press: how it went, and a failure's code. */
type Said = { words: string; problem: false } | { words: string; problem: true; code: string };

const REQUIRED = new Set<string>(REQUIRED_HOSTS.map(({ pattern }) => pattern));

/** What the leave for every site is for, in the list: never a form on one, which is asked for by itself. */
const FOR_POSTINGS =
  'To show a job’s posting from its employer’s own site. fillfree still asks before it fills in a form on a new one.';

/** "For your Gemini key", where a connection asks its AI at that site. */
function usedBy(pattern: string, connections: readonly Connection[]): string | undefined {
  if (pattern === EVERY_SITE) return FOR_POSTINGS;
  const names = connections
    .filter((connection) => sitesOf(connection).includes(pattern))
    .map(connectionNameInSentence);
  return names.length === 0 ? undefined : `For ${names.join(' and ')}`;
}

export function Sites({
  sites,
  connections,
}: {
  sites: SitesInUse;
  connections: Pick<Connections, 'list'>;
}) {
  const id = useId();
  const [read, setRead] = useState<Read | 'unread'>();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<Said>();
  // How the last "Allow again" went, said under the list it's in.
  const [asked, setAsked] = useState<Said>();
  const allowedTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let gone = false;
    let asked = 0;
    const load = () => {
      asked += 1;
      const now = asked;
      // Without the connections, the sites still show, only without the AI each is for.
      const connected = connections.list().catch((): Connection[] => []);
      Promise.all([sites.allowed(), connected]).then(
        ([granted, all]) => {
          if (!gone && now === asked) setRead({ granted: new Set(granted), connections: all });
        },
        () => {
          if (!gone && now === asked) setRead('unread');
        },
      );
    };
    load();
    const stop = sites.onChange(load);
    return () => {
      gone = true;
      stop();
    };
  }, [sites, connections]);

  const remove = (pattern: string) => {
    const name = siteName(pattern);
    sites.remove(pattern).then(
      () => {
        setSaid({
          words:
            pattern === EVERY_SITE
              ? `Removed ${name}. fillfree asks before it shows a posting from an employer’s own site again.`
              : `Removed ${name}. fillfree asks before it uses it again.`,
          problem: false,
        });
        allowedTitle.current?.focus();
      },
      () => {
        setSaid({ ...named(NAMED_ERRORS.siteRemoved, name), problem: true });
      },
    );
  };

  /**
   * Asks the browser for a site again. Called straight from the press, so the browser counts it
   * as the person's; where they say no, or it can't ask, the list says so.
   */
  const allowAgain = (pattern: string) => {
    const name = siteName(pattern);
    sites.request(pattern).then(
      (allowed) => {
        setAsked(allowed ? undefined : { words: `${name} is still turned off.`, problem: false });
      },
      () => {
        setAsked({ ...named(NAMED_ERRORS.siteAsked, name), problem: true });
      },
    );
  };

  useGlide();
  const shown = typeof read === 'object' ? read : undefined;
  const mine = shown
    ? [...shown.granted]
        .filter((pattern) => !REQUIRED.has(pattern))
        .sort((one, other) => siteName(one).localeCompare(siteName(other)))
    : [];
  const off = shown ? REQUIRED_HOSTS.filter(({ pattern }) => !shown.granted.has(pattern)) : [];

  return (
    <SettingsSection
      id={`${id}-title`}
      title="Sites fillfree may use"
      lead="These are the only sites fillfree may read or send to. For any other, it asks you first."
    >
      {read === 'unread' && (
        <Failure error={ERRORS.sitesRead} step="settings" className={styles['problem']} />
      )}
      {shown && (
        <>
          <h3 id={`${id}-allowed`} ref={allowedTitle} tabIndex={-1} className={styles['subTitle']}>
            Sites you allowed
          </h3>
          {mine.length === 0 ? (
            <p data-glide data-fades-out className={shell['sectionText']}>
              None yet. When an application is on a site that isn’t listed here, fillfree asks you
              there.
            </p>
          ) : (
            <ul className={styles['sites']} aria-labelledby={`${id}-allowed`}>
              {mine.map((pattern) => {
                const use = usedBy(pattern, shown.connections);
                return (
                  <li
                    key={pattern}
                    data-glide
                    data-fades-out
                    className={`${styles['site'] ?? ''} ${ways['row'] ?? ''}`}
                  >
                    <span className={styles['what']}>
                      <span className={styles['name']}>
                        {isEverySite(pattern) ? (
                          capitalized(siteName(pattern))
                        ) : (
                          <Address>{siteName(pattern)}</Address>
                        )}
                      </span>
                      {use !== undefined && <span className={styles['use']}>{use}</span>}
                    </span>
                    <span className={ways['later']}>
                      <Button
                        variant="link"
                        aria-label={`Remove ${siteName(pattern)}`}
                        onPress={() => {
                          remove(pattern);
                        }}
                      >
                        Remove
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p role="status" className={styles['said']}>
            {said?.problem === false ? said.words : ''}
          </p>
          {said?.problem === true && (
            <Failure error={said} step="settings" className={styles['problem']} />
          )}
          <h3 data-glide id={`${id}-came`} className={styles['subTitle']}>
            Sites it came with
          </h3>
          <p data-glide className={shell['sectionText']}>
            The job boards and application sites fillfree supports. They go when you remove fillfree
            from your browser.
          </p>
          {off.length > 0 && (
            <>
              <p data-glide data-fades-out id={`${id}-off`} className={shell['sectionText']}>
                Turned off in your browser’s settings:
              </p>
              <ul className={styles['sites']} aria-labelledby={`${id}-off`}>
                {off.map(({ pattern, use }) => (
                  <li key={pattern} data-glide data-fades-out className={styles['site']}>
                    <span className={styles['what']}>
                      <span className={styles['name']}>
                        <Address>{siteName(pattern)}</Address>
                      </span>
                      <span className={styles['use']}>{use}</span>
                    </span>
                    <Button
                      variant="link"
                      aria-label={`Allow again: ${siteName(pattern)}`}
                      onPress={() => {
                        allowAgain(pattern);
                      }}
                    >
                      Allow again
                    </Button>
                  </li>
                ))}
              </ul>
              <p role="status" className={styles['said']}>
                {asked?.problem === false ? asked.words : ''}
              </p>
              {asked?.problem === true && (
                <Failure error={asked} step="settings" className={styles['problem']} />
              )}
            </>
          )}
          <div data-glide>
            <Button
              variant="link"
              aria-expanded={open}
              {...(open && { 'aria-controls': `${id}-came-list` })}
              onPress={() => {
                setOpen(!open);
              }}
            >
              {open ? 'Hide them' : `Show all ${String(REQUIRED_HOSTS.length)}`}
            </Button>
          </div>
          {open && (
            <ul
              data-glide
              data-opens
              data-fades-out
              id={`${id}-came-list`}
              className={styles['sites']}
              aria-labelledby={`${id}-came`}
            >
              {REQUIRED_HOSTS.map(({ pattern, use }) => (
                <li key={pattern} className={styles['site']}>
                  <span className={styles['what']}>
                    <span className={styles['name']}>
                      <Address>{siteName(pattern)}</Address>
                    </span>
                    <span className={styles['use']}>
                      {shown.granted.has(pattern)
                        ? use
                        : `${use}. Turned off in your browser’s settings`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </SettingsSection>
  );
}
