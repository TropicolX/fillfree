import { ButtonLink } from '../../ui/components/Button';
import { hrefOf } from '../router';
import { connectWords, isWritten, NOTHING_TO_WRITE_FROM, withoutAiWords } from './letter-words';
import type { LetterHere } from './letters';
import styles from './tailoring-ask.module.css';

/*
 * Their AI's part in a job's letter, over it, in a card of its own as the resume's is: before
 * their AI has written it, why it can't, with the way to put that right, while the letter stays
 * theirs to write.
 */
export function LetterAsk({ here }: { here: LetterHere }) {
  if (isWritten(here.letter)) return null;
  if (here.nothing === true) {
    return (
      <div className={styles['ask']}>
        <p className={styles['said']}>{NOTHING_TO_WRITE_FROM}</p>
        <ButtonLink variant="link" href={hrefOf('stories')}>
          Add a story
        </ButtonLink>
      </div>
    );
  }
  if (here.why === undefined) return null;
  return (
    <div className={styles['ask']}>
      <p className={styles['said']}>{withoutAiWords(here.why)}</p>
      <ButtonLink variant="link" href={hrefOf('settings')}>
        {connectWords(here.why)}
      </ButtonLink>
    </div>
  );
}
