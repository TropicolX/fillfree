import { ErrorCode } from '../../errors/Failure';
import type { Ending } from '../ai-sign-in/way-in';
import styles from './your-ai.module.css';

/**
 * Why a connection isn't answering: its words, a link where the AI's company has a page for it,
 * and the code where it's an error.
 */
export interface Outcome {
  words: string;
  link?: { label: string; href: string };
  code?: string;
}

/** The same of a sign-in that went through, with no model answering yet. */
export function outcomeOf({ title, body, code, ways }: Ending): Outcome {
  const page = ways.find((way) => 'href' in way);
  return {
    words: `${title} ${body}`,
    ...(code === undefined ? {} : { code }),
    ...(page === undefined ? {} : { link: { label: page.words, href: page.href } }),
  };
}

/** Under a connection's row: why its test failed, or it's signed in to and no model answers. */
export function RowOutcome({ outcome: { words, link, code } }: { outcome: Outcome }) {
  return (
    <div className={styles['result']} data-status="failed">
      <p className={styles['resultWords']}>
        {words}
        {link !== undefined && (
          <>
            {' '}
            <a href={link.href} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          </>
        )}
      </p>
      {code !== undefined && <ErrorCode error={{ code }} step="settings" />}
    </div>
  );
}
