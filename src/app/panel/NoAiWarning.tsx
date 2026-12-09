import { useEffect, useId, useRef } from 'react';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import { Button } from '../../ui/components/Button';
import type { NoAiHere } from './seen';
import styles from './no-ai-warning.module.css';

interface NoAiWarningProps {
  noAi: NoAiHere;
  /** "Write my own answers" or "Use my AI anyway". */
  onChoose: (choice: NoAiChoice) => void;
  /** "Change", by what they chose. */
  onChange: () => void;
}

/**
 * An employer that asks for no AI (SPEC 2.4; DESIGN 6, "An employer that asks for no AI"): until
 * they choose, a block that quotes the employer and offers both choices; once they have, one quiet
 * line that says what they chose, with "Change". The keyboard follows their press: to the block's
 * heading as "Change" brings it back, and to the line once they choose, as what they pressed is
 * gone. Never on its own as it first shows, so it takes nothing from the card.
 */
export function NoAiWarning({ noAi, onChoose, onChange }: NoAiWarningProps) {
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // Whether the last press was here, so the keyboard moves only after one.
  const pressed = useRef(false);
  const choosing = noAi.chose === undefined || noAi.changing === true;
  const who = noAi.company ?? 'This employer';

  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    (choosing ? title : line).current?.focus();
  }, [choosing]);

  const choose = (choice: NoAiChoice) => {
    pressed.current = true;
    onChoose(choice);
  };

  if (!choosing) {
    return (
      <div className={styles['chosen']}>
        <p ref={line} tabIndex={-1} className={styles['line']}>
          {noAi.chose === 'myself'
            ? `${who} asks you not to use AI, so fillfree asks yours nothing here.`
            : `${who} asks you not to use AI. You chose to use yours here.`}
        </p>
        <Button
          variant="link"
          onPress={() => {
            pressed.current = true;
            onChange();
          }}
        >
          Change
        </Button>
      </div>
    );
  }
  return (
    <section className={styles['warning']} aria-labelledby={heading}>
      <h2 id={heading} ref={title} tabIndex={-1} className={styles['title']}>
        {who} asks you not to use AI
      </h2>
      <blockquote className={styles['said']}>
        <p>“{noAi.said}”</p>
      </blockquote>
      {noAi.chose !== 'their-ai' && (
        <p className={styles['note']}>Until you choose, fillfree asks your AI nothing here.</p>
      )}
      <div className={styles['actions']}>
        <Button
          variant="secondary"
          onPress={() => {
            choose('myself');
          }}
        >
          Write my own answers
        </Button>
        <Button
          variant="link"
          onPress={() => {
            choose('their-ai');
          }}
        >
          Use my AI anyway
        </Button>
      </div>
      {noAi.company !== undefined && (
        <p className={styles['note']}>fillfree remembers this for {noAi.company}.</p>
      )}
    </section>
  );
}
