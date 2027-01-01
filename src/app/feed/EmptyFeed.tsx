import { useEffect, useState } from 'react';
import { ButtonLink } from '../../ui/components/Button';
import { Blank } from '../../ui/components/Blank';
import { CHANGE_FEED } from '../router';
import { feedFromWords } from './empty-words';
import styles from './feed.module.css';
import empty from './empty-feed.module.css';

/*
 * The Jobs page with no job yet (DESIGN 7, "An empty page shows what comes"): under the setup
 * card, what the feed reads and a way to change it, then the feed's rows to come, as slots.
 */

export function EmptyFeed({
  employers,
}: {
  /** The employers whose boards the feed reads; none where the page can't read them. */
  employers?: (() => Promise<readonly unknown[]>) | undefined;
}) {
  // Nothing said until they're read: a count that changes as it lands would be read twice.
  const [counted, setCounted] = useState<number | 'unread'>();
  const count = employers === undefined ? 'unread' : counted;
  useEffect(() => {
    if (employers === undefined) return;
    const gone = new AbortController();
    employers().then(
      (kept) => {
        if (!gone.signal.aborted) setCounted(kept.length);
      },
      () => {
        if (!gone.signal.aborted) setCounted('unread');
      },
    );
    return () => {
      gone.abort();
    };
  }, [employers]);

  return (
    <div className={styles['feed']}>
      {/* Its room held while the count is read, so the rows under it don't move. */}
      <div className={styles['summary']}>
        {count !== undefined && (
          <>
            <p className={styles['count']}>
              {feedFromWords(count === 'unread' ? undefined : count)}
            </p>
            <ButtonLink variant="link" href={CHANGE_FEED}>
              Change them
            </ButtonLink>
          </>
        )}
      </div>
      <div className={empty['rows']}>
        {[0, 1, 2].map((each) => (
          <div key={each} className={empty['row']}>
            <Blank is="mark" className={empty['mark']} />
            <span className={empty['job']}>
              <Blank is="line" className={empty['title']} />
              <Blank is="line" className={empty['meta']} />
            </span>
            <Blank is="mark" className={empty['apply']} />
          </div>
        ))}
      </div>
      <p className={empty['next']}>Your first jobs land here after the next read.</p>
    </div>
  );
}
