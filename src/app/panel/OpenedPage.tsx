import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import type { OpenedFor } from '../opened-for';
import { AllowHere } from './AllowHere';
import styles from './application.module.css';
import head from './job-head.module.css';
import { overJob } from './job-named';

/**
 * The job a press of "Apply" opened the tab for, named as a form's view names its own, over what
 * the panel says until there's a form to read.
 */
export function OpenedHead({ doing, job }: { doing: string; job: OpenedFor }) {
  return (
    <header className={head['named']}>
      <span className={head['eyebrow']}>{overJob(doing, job.company)}</span>
      <h1 className={head['title']}>{job.title}</h1>
    </header>
  );
}

/**
 * The panel beside a page "Apply" opened, once it has loaded with no form fillfree can read (DESIGN
 * 7, "The panel while a page loads"): why, and what gets it reading. On a site it isn't allowed on,
 * it asks to be. Where the page moved on to a site the browser doesn't name to fillfree, a press
 * of fillfree's icon lets it see which, and then it asks. In Firefox the icon closes an open
 * sidebar, so there it's closed first.
 */
export function OpenedPage({
  job,
  hidden,
  allow,
  onAllow,
  build = import.meta.env.BROWSER,
}: {
  job: OpenedFor;
  hidden: boolean;
  /** An address on the site to ask for, where it's one the person could allow. */
  allow?: string | undefined;
  /** Asks the browser for a site, straight from the press; says whether it was allowed. */
  onAllow: (address: string) => Promise<boolean>;
  build?: string;
}) {
  return (
    <div className={styles['application']}>
      <OpenedHead doing="Opened" job={job} />
      {allow !== undefined ? (
        <AllowHere key={allow} address={allow} onAllow={onAllow} opened />
      ) : hidden ? (
        <EmptyState
          title={
            <>
              fillfree isn’t allowed <Highlighter size="title">here</Highlighter> yet.
            </>
          }
        >
          {build === 'firefox'
            ? 'Once you see the form, close this sidebar, then click fillfree’s icon in your toolbar. It asks to read it.'
            : 'Once you see the form, click fillfree’s icon in your browser’s toolbar, and it asks to read it.'}
        </EmptyState>
      ) : (
        <EmptyState
          title={
            <>
              no form on this <Highlighter size="title">page.</Highlighter>
            </>
          }
        >
          Open the job’s form, and fillfree reads it here.
        </EmptyState>
      )}
    </div>
  );
}
