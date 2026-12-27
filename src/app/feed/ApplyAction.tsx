import { useContext, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { sourceName } from '../../feed/names';
import { appliedByListing, whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import { Button, ButtonLink, type ButtonLinkProps } from '../../ui/components/Button';
import { useLongWait } from '../../ui/components/long-wait';
import { PanelBeside } from '../panel-beside';
import styles from './feed.module.css';

type Presses = Pick<ButtonLinkProps, 'onPress' | 'onPressStart'>;

/*
 * A job's way to apply, in its row of the feed: a board is where a job is found, never where it's
 * applied to. Where the employer's page is known it's "Apply", to that page, and the same press
 * opens the side panel, which fills its form, or on the employer's own site goes on with them to
 * it. Where it isn't, it's looked for at the person's press, on the employers' boards, and kept
 * with the job. Where it's not there, or could be any of several, the listing is where the person
 * goes on from: a page to read, with no form for the panel to fill, so the panel stays as it is.
 * One found on a board whose terms ask for its own link is applied to there, by its name: "Apply on
 * Himalayas", a page with no form either. In a row it's the row's one quiet button, at its end; on
 * the job's detail, where it's the page's way on, and on the best job's card, it's the primary
 * button.
 */
export function ApplyAction({
  job,
  find,
  look = 'row',
}: {
  job: Job;
  /** Looks for the job's own page on the employers' boards, and keeps what's found. */
  find: (job: Job) => Promise<unknown>;
  look?: 'row' | 'best' | 'detail' | 'head';
}) {
  const [finding, setFinding] = useState(false);
  const long = useLongWait(finding);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  const openPanel = useContext(PanelBeside);
  const address = whereToApply(job);
  // On the job's head, the brand ground's white pill; on its detail beside the list and on the best
  // job's card, the one primary button; in a row, the row's one quiet button.
  const variant = look === 'head' ? 'cta' : look === 'row' ? 'secondary' : 'primary';
  const goTo = (href: string, label: string, words: string, presses?: Presses) => (
    <ButtonLink
      variant={variant}
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      {...presses}
    >
      {words}
    </ButtonLink>
  );
  if (address !== undefined) {
    const open = () => {
      openPanel({ title: job.title, company: job.company, address });
    };
    return goTo(address, `Apply: ${job.title}`, 'Apply', {
      onPress: ({ pointerType }) => {
        if (pointerType !== 'keyboard') open();
      },
      // The Enter key opens the page as it goes down, and is let go in the new tab.
      onPressStart: ({ pointerType }) => {
        if (pointerType === 'keyboard') open();
      },
    });
  }
  if (appliedByListing(job)) {
    const words = `Apply on ${sourceName(job.source)}`;
    return goTo(job.listing, `${words}: ${job.title}`, words);
  }
  if (job.application.state !== 'unknown') {
    return goTo(job.listing, `Open the listing: ${job.title}`, 'Open the listing');
  }
  const words = long ? 'Finding…' : failed ? ERRORS.boardsUnreached.words : 'Find where to apply';
  // Its words first, so a press by voice of what's shown finds it (WCAG 2.5.3), less the error's
  // full stop before the job.
  const label = `${words.replace(/\.$/u, '')}: ${job.title}`;
  const press = () => {
    setFinding(true);
    setFailed(false);
    // Where the boards couldn't be reached, nothing's kept, and it says so to try again.
    void find(job)
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setFinding(false);
      });
  };
  // A press, where the others are links, but the way on all the same, so it looks it.
  return (
    <div className={styles['way']}>
      <Button variant={variant} isDisabled={finding} aria-label={label} onPress={press}>
        {words}
      </Button>
      {failed && <ErrorCode error={ERRORS.boardsUnreached} {...shown} />}
    </div>
  );
}
