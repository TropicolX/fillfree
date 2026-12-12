import { useEffect, useState } from 'react';
import { Failure } from '../../errors/Failure';
import { linkedInJobAddress } from '../../page/posting/linkedin-job';
import { siteNamed } from '../../report/report';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { EmptyState } from '../../ui/components/States';
import { JobSaved, OpenIt } from './JobSaved';
import type { Saved, Saving } from './saving';
import styles from './saving.module.css';

// The name held together: "Easy" never ends a line without "Apply".
const ASK = 'fillfree reads a form here only when you ask, so open Easy\u00a0Apply first.';
const OR_SAVE =
  'fillfree reads a page here only when you ask: open Easy\u00a0Apply to fill it in, or save ' +
  'the job for later.';

/**
 * The panel on LinkedIn, where fillfree reads a page only when asked (SPEC 2.6): "Read this form"
 * for Easy Apply and, with a job open, "Save this job" under it, or "In your applications" where
 * it's kept already, known from the address alone. Saved, the job takes the state's place until
 * "Done". Give it a `key` of the job open, so another job starts afresh.
 */
export function AskHere({
  tabId,
  page,
  saving,
  onRead,
}: {
  tabId: number;
  /** The page's address, with the job open in it. */
  page: string;
  /** Left out where nothing can be saved. */
  saving: Saving | undefined;
  onRead: () => void;
}) {
  const job = linkedInJobAddress(page);
  // The application kept for the job: unknown until it's looked up, `null` for none.
  const [kept, setKept] = useState<string | null | undefined>(undefined);
  const [pressed, setPressed] = useState<{ is: 'ready' } | { is: 'saving' } | Saved>({
    is: 'ready',
  });
  useEffect(() => {
    if (job === undefined || saving === undefined) return undefined;
    let current = true;
    saving.keptAt(job).then(
      (id) => {
        if (current) setKept(id ?? null);
      },
      // Unknown, it's offered: saving again joins what's kept.
      () => {
        if (current) setKept(null);
      },
    );
    return () => {
      current = false;
    };
  }, [job, saving]);
  if (pressed.is === 'saved') {
    const { id } = pressed.job;
    return (
      <JobSaved
        job={pressed.job}
        onDone={() => {
          setKept(id);
          setPressed({ is: 'ready' });
        }}
      />
    );
  }
  const save = () => {
    if (saving === undefined) return;
    setPressed({ is: 'saving' });
    void saving.save(tabId).then(setPressed);
  };
  // Offered from the start, as most jobs aren't kept: "In your applications" comes in its place
  // once the job is found kept.
  const offered = job !== undefined && saving !== undefined && typeof kept !== 'string';
  return (
    <EmptyState
      title={
        <>
          on LinkedIn, you <Highlighter size="title">start</Highlighter> it.
        </>
      }
      action={{ label: 'Read this form', onPress: onRead }}
      after={
        typeof kept === 'string' ? (
          <p className={styles['kept']}>
            In your applications
            <OpenIt id={kept} />
          </p>
        ) : offered ? (
          <div className={styles['offer']}>
            <Button variant="link" isPending={pressed.is === 'saving'} onPress={save}>
              {pressed.is === 'saving' ? 'Saving…' : 'Save this job'}
            </Button>
            {pressed.is === 'failed' && (
              <Failure
                error={pressed.error}
                className={styles['unsaved']}
                lowercase
                step="saving"
                site={siteNamed(page)}
              />
            )}
          </div>
        ) : undefined
      }
    >
      {offered ? OR_SAVE : ASK}
    </EmptyState>
  );
}
