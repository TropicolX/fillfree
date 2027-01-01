import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { ErrorCode, Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { logger } from '../../lib/logger';
import { figure } from '../../lib/written-in';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Field } from '../../ui/components/Field';
import { useGlide } from '../../ui/components/Glide';
import { showToast } from '../../ui/components/Toast';
import shell from '../shell.module.css';
import styles from './startup-jobs.module.css';
import type { StartupJobsKey, StartupJobsNow } from './startup-jobs-key';

/*
 * Startup Jobs, in Settings' "Job board" (DESIGN 7, "The job board on the Jobs page"): a key of
 * their own brings all its jobs, and is tried with one request before it's kept, as an AI's is.
 */

/** Where a key is made, once they have an account there. */
const KEYS_AT = 'https://startup.jobs/account/api_keys';

const PASTE_FIRST = 'Paste your key first.';
const NOT_TAKEN = 'Startup Jobs didn’t accept this key. Check that the whole key was copied.';
/** Said of one that was taken once, and isn't any more. */
const TAKEN_NO_MORE = 'Startup Jobs doesn’t accept your key any more. Paste a new one.';

/** What their key has brought. */
function broughtWords({ isRead, jobs, coming }: StartupJobsNow): string {
  if (!isRead) return 'Choose countries to see its jobs.';
  const count = `${figure(jobs)} ${jobs === 1 ? 'job' : 'jobs'}`;
  if (coming)
    return jobs === 0 ? 'Its jobs are on their way.' : `${count} so far, with more coming.`;
  return jobs === 0
    ? 'It has no jobs from the last two weeks in the countries above.'
    : `${count} from the last two weeks.`;
}

export function StartupJobs({
  startupJobs,
  opened = false,
}: {
  startupJobs: StartupJobsKey;
  /** The page was opened for this, from a job with no posting: its heading has the keyboard. */
  opened?: boolean;
}) {
  const now = useSyncExternalStore(startupJobs.now.subscribe, startupJobs.now.value);
  const isUnread = useSyncExternalStore(
    startupJobs.now.subscribe,
    () => startupJobs.now.isUnread?.() ?? false,
  );
  const part = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const named = useId();
  const form = useRef<HTMLFormElement>(null);
  const field = useId();
  const [typed, setTyped] = useState('');
  const [trying, setTrying] = useState(false);
  const [wrong, setWrong] = useState<string | ErrorEntry>();
  const [unsaved, setUnsaved] = useState(false);
  const [removed, setRemoved] = useState(false);
  useGlide();

  const isKnown = now !== undefined;
  useEffect(() => {
    if (!opened || !isKnown) return;
    // After the page it's on, which gives its own heading the keyboard as they come to it.
    queueMicrotask(() => {
      // In the middle, as the section it's in says over it what it's part of.
      part.current?.scrollIntoView({ block: 'center' });
      title.current?.focus({ preventScroll: true });
    });
  }, [opened, isKnown]);

  const save = async () => {
    if (trying) return;
    const key = typed.trim();
    form.current?.querySelector('input')?.focus();
    if (key === '') {
      setWrong(PASTE_FIRST);
      return;
    }
    setWrong(undefined);
    setTrying(true);
    try {
      const came = await startupJobs.keep(key);
      if (came === 'kept') {
        setTyped('');
        // The field goes as it's kept, and the keyboard with it.
        title.current?.focus();
      } else setWrong(came === 'refused' ? NOT_TAKEN : ERRORS.startupJobsUnreached);
    } catch (error) {
      logger.error('Settings: a key for Startup Jobs couldn’t be kept', error);
      setWrong(ERRORS.settingSaved);
    } finally {
      setTrying(false);
    }
  };

  const remove = async () => {
    setUnsaved(false);
    setRemoved(true);
    try {
      const putBack = await startupJobs.remove();
      title.current?.focus();
      showToast({
        text: 'Key removed. The jobs it brought go within a week.',
        undo: () =>
          putBack().then(
            () => undefined,
            (error: unknown) => {
              logger.error('Settings: a key for Startup Jobs couldn’t be put back', error);
              setUnsaved(true);
              return false as const;
            },
          ),
      });
    } catch (error) {
      logger.error('Settings: a key for Startup Jobs couldn’t be removed', error);
      setUnsaved(true);
    }
  };

  if (now === undefined) {
    if (!isUnread) return null;
    return (
      <div role="group" aria-labelledby={named} className={styles['part']}>
        <h3 id={named} className={styles['title']}>
          Startup Jobs
        </h3>
        <Trouble error={ERRORS.settingsRead} step="settings" />
      </div>
    );
  }
  // With no country it's read for, it's here only for a key they have or came to add: that still
  // brings the posting of a job they've kept. One just removed leaves it where the keyboard is.
  if (!now.isRead && now.key === 'none' && !opened && !removed) return null;
  const error = wrong ?? (now.key === 'refused' && typed === '' ? TAKEN_NO_MORE : undefined);
  const words = typeof error === 'string' ? error : error?.words;
  return (
    <div
      ref={part}
      data-glide
      data-fades-out
      role="group"
      aria-labelledby={named}
      className={styles['part']}
    >
      <h3 id={named} ref={title} tabIndex={-1} className={styles['title']}>
        Startup Jobs
      </h3>
      {now.key === 'kept' ? (
        <>
          <p role="status" className={shell['sectionText']}>
            {`Your key is saved. ${broughtWords(now)}`}
          </p>
          <Button variant="secondary" onPress={() => void remove()}>
            Remove key
          </Button>
        </>
      ) : (
        <>
          <p className={shell['sectionText']}>
            {now.isRead
              ? 'Its newest jobs come by themselves. A key of your own brings all of them from its last two weeks, each with its posting.'
              : 'A key of your own brings the posting of a job you’ve kept from there. Once you’ve chosen countries, it brings all its jobs from the last two weeks.'}{' '}
            It’s free with an account there.
          </p>
          <form
            ref={form}
            className={styles['form']}
            // What's wrong with it is said beside it, and it can be sent again.
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className={styles['field']}>
              <Field
                id={field}
                label="Your key"
                type="password"
                autoComplete="off"
                spellCheck="false"
                value={typed}
                onChange={(value) => {
                  setTyped(value);
                  setWrong(undefined);
                }}
                {...(words === undefined ? {} : { error: words })}
              />
              {typeof error === 'object' && <ErrorCode error={error} step="settings" />}
              {/* The field's error, read out as it comes, as focus stays in the field. */}
              {wrong !== undefined && (
                <p role="alert" className={styles['spoken']}>
                  {words}
                </p>
              )}
            </div>
            <div className={styles['ways']}>
              <NeedsInternet>
                <Button variant="secondary" type="submit" isPending={trying} working="Trying it">
                  Save key
                </Button>
              </NeedsInternet>
              <ButtonLink variant="link" href={KEYS_AT} target="_blank" rel="noreferrer">
                Get a key
              </ButtonLink>
              {now.key === 'refused' && (
                <Button variant="link" onPress={() => void remove()}>
                  Remove key
                </Button>
              )}
            </div>
          </form>
        </>
      )}
      {unsaved && (
        <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
      )}
      <p className={styles['who']}>
        With your key, Startup Jobs sees the countries above and the postings asked for, and nothing
        else from your profile.
      </p>
    </div>
  );
}
