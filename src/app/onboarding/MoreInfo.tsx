import { useId, useState, type ReactNode } from 'react';
import { Button } from 'react-aria-components';
import styles from './ai-step.module.css';

/**
 * A few more words a press away, inside a card's note: "how this works", "what it needs". A button
 * with `aria-expanded`, so it works from the keyboard and screen readers say whether it's open.
 */
export function MoreInfo({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <Button
        className={styles['more']}
        aria-expanded={open}
        aria-controls={id}
        onPress={() => {
          setOpen((shown) => !shown);
        }}
      >
        <span data-words>{label}</span>
      </Button>
      <span id={id} className={styles['moreText']} hidden={!open}>
        {children}
      </span>
    </>
  );
}
