import { ButtonLink } from '../../ui/components/Button';
import { type Card, STAGE_NAMES } from '../applications/board';
import { hrefOf } from '../router';
import styles from './feed.module.css';

/*
 * A job whose application has gone, in the place of its ways (DESIGN 7, "A job already sent"):
 * where it stands, "In your applications, at Interviewing", as the panel says it of a kept job, and
 * "Open it", to the application. Never "Apply" or "Add to queue" again: it's been sent, and the
 * queue would send it twice. In a row, in the muted small type, as "In your queue" is, on two lines
 * in the ways' column, as it's said beside an open job; on the job's detail beside the list, where
 * it's the page's way on, in the body type and the text's colour; on its head, in the place of its
 * ways, in the lead's type and the ground's text.
 */
export function SentAction({
  sent,
  title,
  look = 'row',
}: {
  sent: Pick<Card, 'id' | 'stage'>;
  /** The job's title, that its "Open it" is told from the others' by. */
  title: string;
  look?: 'row' | 'detail' | 'head';
}) {
  // Its words first, so a press by voice of what's shown finds it (WCAG 2.5.3).
  const openIt = (
    <ButtonLink
      variant="link"
      inLine
      href={hrefOf('applications', sent.id)}
      aria-label={`Open it: ${title}`}
    >
      Open it
    </ButtonLink>
  );
  if (look === 'row') {
    return (
      <p className={styles['sentRow']}>
        <span>In your applications</span>{' '}
        <span>
          at {STAGE_NAMES[sent.stage]} {openIt}
        </span>
      </p>
    );
  }
  return (
    <p
      className={`${styles['sent'] ?? ''} ${styles[look === 'head' ? 'sentHead' : 'sentDetail'] ?? ''}`}
    >
      In your applications, at {STAGE_NAMES[sent.stage]}
      {openIt}
    </p>
  );
}
