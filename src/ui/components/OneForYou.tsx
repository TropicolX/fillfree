import { useId, type ReactNode } from 'react';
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
    <section className={styles['card']} aria-labelledby={title} data-ground="attention">
      <h3 id={title} className={styles['title']}>
        One for you
      </h3>
      {children}
      <p className={styles['question']}>{question}</p>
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
 * Something the person should know before they go on, on the attention card's surface, without
 * the card's answers: such as what Google's free tier does with what it's sent (SPEC 2.3). An
 * action under it is what to do about it, as a link.
 */
export function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: { label: string; onPress: () => void };
}) {
  const heading = useId();
  return (
    <section className={styles['card']} aria-labelledby={heading} data-ground="attention">
      <h3 id={heading} className={styles['title']}>
        {title}
      </h3>
      <p className={styles['question']}>{children}</p>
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
