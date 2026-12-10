import { useContext, useId, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { Pills } from '../../ui/components/Pills';
import { oneTapChoices, oneTapQuestion } from './one-tap-lines';
import type { OneTap, OneTapAnswer } from './seen';
import styles from './ask-one-tap.module.css';

/**
 * A question's one tap question, in its box's place (DESIGN 6, "One thing first"): the one piece
 * an entry of theirs lacks, asked over its choices as pills, the story card's way. A tap keeps it
 * at once, and the pill picked shows so while it's kept. Where it can't be kept, they're told so
 * over the pills, which stay to be tapped again.
 */
export function AskOneTap({
  oneTap,
  going,
  onAnswer,
}: {
  oneTap: OneTap;
  /** Whether an answer is on its way into the form: nothing is tapped meanwhile. */
  going: boolean;
  /** Keeps a tap's answer: over once it's kept, or couldn't be. */
  onAnswer: (answer: OneTapAnswer) => Promise<void>;
}) {
  const label = useId();
  const shown = useContext(ShownAt);
  const [picked, setPicked] = useState<string>();
  const choices = oneTapChoices(oneTap);
  return (
    <div className={styles['one']}>
      <p id={label} className={styles['ask']}>
        {oneTapQuestion(oneTap)}
      </p>
      {oneTap.failed && picked === undefined && (
        <Failure error={ERRORS.pieceUnkept} className={styles['failed']} {...shown} />
      )}
      <Pills
        choices={choices}
        labelledBy={label}
        picked={picked}
        landing={picked !== undefined}
        onPick={(id) => {
          const choice = choices.find((each) => each.id === id);
          if (choice === undefined || picked !== undefined || going) return;
          setPicked(id);
          void onAnswer(choice.answer).finally(() => {
            setPicked(undefined);
          });
        }}
      />
    </div>
  );
}
