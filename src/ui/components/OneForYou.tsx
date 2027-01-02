import { useId, type ReactNode } from 'react';
import { Asked, ForYou } from './Asked';
import { Button } from './Button';
import styles from './card.module.css';

/**
 * A question fillfree must not guess (SPEC 2.4: work authorization, sponsorship, salary, relocation,
 * start date, demographics), put to the user with the form's own answers.
 */
export function OneForYou({
  question,
  answers,
  onAnswer,
  caption = 'fillfree never guesses this. Your answer is saved for next time.',
  children,
}: {
  /** The form's own words, in their own case. */
  question: string;
  answers: readonly string[];
  onAnswer: (answer: string) => void;
  caption?: string;
  /** What the question is about, where it's more than the question: under the title. */
  children?: ReactNode;
}) {
  const title = useId();
  return (
    <section className={styles['card']} aria-labelledby={title}>
      <ForYou as="h3" id={title} />
      {children}
      <Asked as="p">{question}</Asked>
      <div className={styles['answers']}>
        {answers.map((answer) => (
          <Button
            key={answer}
            variant="answer"
            onPress={() => {
              onAnswer(answer);
            }}
          >
            {answer}
          </Button>
        ))}
      </div>
      <p className={styles['caption']}>{caption}</p>
    </section>
  );
}

/**
 * Something the person should know before they go on, drawn as a question of the panel's is, without
 * the answers: such as what Google's free tier does with what it's sent (SPEC 2.3). An
 * action under it is what to do about it, as a link.
 */
export function Notice({
  title,
  children,
  below,
  action,
}: {
  title: string;
  children: ReactNode;
  /** What there is to use, under the words: a value to copy. */
  below?: ReactNode;
  action?: { label: string; onPress: () => void };
}) {
  const heading = useId();
  return (
    <section className={styles['card']} aria-labelledby={heading}>
      <ForYou as="h3" id={heading}>
        {title}
      </ForYou>
      <p className={styles['question']}>{children}</p>
      {below}
      {action !== undefined && (
        <div>
          <Button variant="link" onPress={action.onPress}>
            {action.label}
          </Button>
        </div>
      )}
    </section>
  );
}

/** A value inside a notice that the person copies exactly, such as a server's setting. */
export function Value({ children }: { children: string }) {
  return <code className={styles['value']}>{children}</code>;
}
