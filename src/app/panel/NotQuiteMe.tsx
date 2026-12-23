import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { REASONS, type NotQuite } from '../../writing/not-quite';
import styles from './not-quite-me.module.css';

/** Each reason as the card says it. */
const WORDS: Readonly<Record<NotQuite, string>> = {
  formal: 'Too formal',
  long: 'Too long',
  untrue: 'Not true',
  much: 'Too much',
};

/** What a reason taught fillfree, said under the draft once it's kept as their choice. */
export const TAUGHT: Readonly<Record<NotQuite, string>> = {
  formal: 'I’ll use everyday words from now on.',
  long: 'I’ll write in shorter sentences from now on.',
  untrue: 'I’ll keep closer to your own words from now on.',
  much: 'I’ll keep closer to your own words from now on.',
};

/**
 * "Not quite me" under a draft their AI wrote (DESIGN 6): a link on its own line, and once it's
 * pressed, "What's off?" over the four reasons. Each reason is a button, as a press acts at once.
 * The focus goes to the first, and Escape puts the link back with the focus on it.
 */
export function NotQuiteMe({
  going,
  waits,
  onReason,
}: {
  /** Whether an answer is on its way into the form: no reason is taken meanwhile. */
  going: boolean;
  /**
   * Whether the draft is still being written in: the link is there, unavailable, and a press on it
   * is the card's, which finishes the writing and does no more.
   */
  waits: boolean;
  onReason: (reason: NotQuite) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = useId();
  const reasons = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLButtonElement>(null);
  // Set by a press or Escape, so the focus moves only when they moved it, never as the card shows.
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    if (open) reasons.current?.querySelector('button')?.focus();
    else link.current?.focus();
  }, [open]);

  // Escape anywhere in the reasons puts the link back.
  useEffect(() => {
    const element = reasons.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      moved.current = true;
      setOpen(false);
    };
    element?.addEventListener('keydown', onKey);
    return () => {
      element?.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) {
    return (
      <p className={styles['line']} inert={waits}>
        <Button
          ref={link}
          variant="link"
          isDisabled={waits}
          onPress={() => {
            moved.current = true;
            setOpen(true);
          }}
        >
          Not quite me
        </Button>
      </p>
    );
  }
  return (
    <div ref={reasons} role="group" aria-labelledby={label} className={styles['reasons']}>
      <p id={label} className={styles['label']}>
        What’s off?
      </p>
      <div className={card['answers']}>
        {REASONS.map((reason) => (
          <Button
            key={reason}
            variant="answer"
            isDisabled={going}
            onPress={() => {
              onReason(reason);
            }}
          >
            {WORDS[reason]}
          </Button>
        ))}
      </div>
    </div>
  );
}
