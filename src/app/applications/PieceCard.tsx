import type { RefObject } from 'react';
import { Button } from '../../ui/components/Button';
import { keysFor } from '../onboarding/AnswerCard';
import answerOnce from '../onboarding/answer-once.module.css';
import { AskOneTap } from '../panel/AskOneTap';
import { oneTapChoices, oneTapLine } from '../panel/one-tap-lines';
import type { OneTap, OneTapAnswer } from '../panel/seen';
import styles from './applications.module.css';

/*
 * A piece one of their entries lacks, asked before the queue starts (DESIGN 7): the form's question
 * it's for as the card's title, then the side panel's one tap question, its line over the piece and
 * its choices as pills. A tap keeps it on the entry, so the runs can write the answer from it.
 */
export function PieceCard({
  question,
  oneTap,
  heading,
  onAnswer,
  onSkip,
}: {
  /** The form's question it's asked for, in its words. */
  question: string;
  oneTap: OneTap;
  heading: RefObject<HTMLHeadingElement | null>;
  /** Keeps a tap's answer on the entry: over once it's kept, or couldn't be. */
  onAnswer: (answer: OneTapAnswer) => Promise<void>;
  onSkip: () => void;
}) {
  const choices = oneTapChoices(oneTap).length;
  return (
    <>
      <h4 ref={heading} tabIndex={-1} className={answerOnce['sectionQuestion']}>
        {question}
      </h4>
      <p className={styles['pieceLine']}>{oneTapLine(oneTap)}</p>
      <AskOneTap oneTap={oneTap} going={false} onAnswer={onAnswer} />
      <div className={answerOnce['foot']}>
        <Button variant="link" onPress={onSkip}>
          Skip this question
        </Button>
        {/* Pills answer the keys 1 to 9: past nine choices, not every one has a key. */}
        {choices <= 9 && <span className={answerOnce['keys']}>{keysFor(choices)}</span>}
      </div>
    </>
  );
}
