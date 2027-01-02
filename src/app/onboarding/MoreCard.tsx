import type { ReactNode, RefObject } from 'react';
import { Pills } from '../../ui/components/Pills';
import { keysFor } from './AnswerCard';
import { CardFoot } from './CardFoot';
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
  unsaved,
  still = false,
}: {
  question: RefObject<HTMLHeadingElement | null> | undefined;
  /** The answer just picked, which plays the small moment. */
  picked: string | undefined;
  onPick: (choice: 'now' | 'not-say') => void;
  onLater: (() => void) | undefined;
  /** That "Prefer not to say to all" wasn't saved, and the way to try again. */
  unsaved?: ReactNode;
  still?: boolean;
}) {
  const asked = 'Answer four more now?';
  return (
    <>
      {still ? (
        <p className={styles['question']}>{asked}</p>
      ) : (
        <h2 id="the-question" ref={question} tabIndex={-1} className={styles['question']}>
          {asked}
        </h2>
      )}
      <p className={styles['note']}>
        Some forms also ask about sexual orientation, being transgender, religion and pronouns.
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
      {unsaved}
      <CardFoot onLater={onLater} keys={keysFor(CHOICES.length)} />
    </>
  );
}
