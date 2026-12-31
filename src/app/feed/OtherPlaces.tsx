import { VisuallyHidden } from 'react-aria-components';
import type { Others } from '../../job-board/job-list';
import type { ListedJob } from '../../job-board/listed';
import { DOT } from '../../lib/text';
import { opensHere } from '../../ui/opens-here';
import styles from './feed.module.css';
import { othersWords, placesWords } from './job-words';

/**
 * In how many more places a job is, after its own on its row and its page: a link to the list of
 * them. On a row (`isShort`) with no room for that, it's in how many in all, its own among them.
 */
export function OtherPlaces({
  job,
  others,
  address,
  onOpen,
  isShort = false,
}: {
  job: ListedJob;
  others: Others;
  address: string;
  onOpen?: (() => void) | undefined;
  isShort?: boolean;
}) {
  const afterItsOwn = job.place !== '' && others.places > 0;
  const gives = isShort && afterItsOwn;
  const withPlace = gives ? styles['withPlace'] : undefined;
  // A row is one line of parts, each without the spaces at its ends.
  const and = isShort ? '\u00a0and\u00a0' : ' and ';
  return (
    <span className={styles['morePlaces']}>
      {afterItsOwn ? <span className={withPlace}>{and}</span> : DOT}
      {gives && <span className={styles['forPlace']}>{DOT}</span>}
      <a
        href={address}
        className={styles['source']}
        onClick={(event) => {
          if (opensHere(event)) onOpen?.();
        }}
      >
        <span className={withPlace}>{othersWords(others)}</span>
        {gives && <span className={styles['forPlace']}>{placesWords(others)}</span>}
        <VisuallyHidden elementType="span">{` for ${job.title} at ${job.company}`}</VisuallyHidden>
      </a>
    </span>
  );
}
