import type { RefObject } from 'react';
import { Button } from '../../ui/components/Button';
import { Pills } from '../../ui/components/Pills';
import { keysFor } from './AnswerCard';
import styles from './answer-once.module.css';

/** The card's two answers: their cards now, or "Prefer not to say" to each of them. */
const CHOICES = [
  { id: 'now', words: 'Answer them now' },
  { id: 'not-say', words: 'Prefer not to say to all' },
];

/**
 * The self-ID questions fewer forms ask, as one card before their own (DESIGN 6, "Self-ID on
 * “answer once”"): answered now, a card each, declined all at once, or left for the forms that ask
 * them. Still, it's a picture of the card just answered, as it looked.
 */
export function MoreCard({
  question,
  picked,
  onPick,
  onLater,
  still = false,
}: {
  question: RefObject<HTMLHeadingElement | null> | undefined;
  /** The answer just picked, which plays the small moment. */
  picked: string | undefined;
  onPick: (choice: 'now' | 'not-say') => void;
  onLater: (() => void) | undefined;
  still?: boolean;
}) {
  const asked =
    'Some forms also ask about sexual orientation, being transgender, religion and pronouns. ' +
    'Answer these now?';
  return (
    <>
      <span className={styles['label']}>More about you</span>
      {still ? (
        <p className={styles['question']}>{asked}</p>
      ) : (
        <h2 id="the-question" ref={question} tabIndex={-1} className={styles['question']}>
          {asked}
        </h2>
      )}
      <p className={styles['note']}>
        fillfree fills them only where a form asks, and never shows them to an AI.
      </p>
      <Pills
        labelledBy="the-question"
        choices={CHOICES}
        picked={picked}
        landing={picked !== undefined}
        keys={!still}
        onPick={(id) => {
          onPick(id === 'now' ? 'now' : 'not-say');
        }}
      />
      <div className={styles['foot']}>
        {onLater !== undefined && (
          <Button variant="link" onPress={onLater}>
            Ask me when it comes up
          </Button>
        )}
        <span className={styles['keys']}>{keysFor(CHOICES.length)}</span>
      </div>
    </>
  );
}
