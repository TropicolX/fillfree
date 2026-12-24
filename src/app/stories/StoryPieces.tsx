import { useId } from 'react';
import type { BankEntry } from '../../bank/entry';
import { storyPieces } from '../../questions/gaps';
import { PieceList } from './PieceList';
import styles from './stories.module.css';

/*
 * A story's four parts, beside it on its page (SPEC 4.14's strength bar, part by part; DESIGN 7).
 * Its head's "Add to my story" opens the editor in their words, where all four are found.
 */
export function StoryPieces({ story }: { story: Pick<BankEntry, 'words' | 'taps' | 'facts'> }) {
  const heading = useId();
  return (
    <section className={styles['part']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['title']}>
        Its four parts
      </h3>
      <PieceList has={storyPieces(story)} />
    </section>
  );
}
