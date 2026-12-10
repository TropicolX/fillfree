import { useId, useRef } from 'react';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import styles from '../../ui/components/tap-card.module.css';
import { useGrow } from '../../ui/grow';

/**
 * A box on a tap card for a part of the question its taps don't answer (DESIGN 6, "A part what
 * drew them can't answer"): the part as the form asks it, in the field-label style, over a box
 * that grows with their words, which they can say rather than type, as the card's line.
 */
export function PartBox({
  part,
  value,
  onChange,
  speech,
}: {
  /** The part, in the form's words. */
  part: string;
  value: string;
  onChange: (value: string) => void;
  speech?: Speech | undefined;
}) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  useGrow(box, value);
  return (
    <>
      <label htmlFor={id} className={styles['label']}>
        {part}
      </label>
      <SayIt
        speech={speech}
        look="icon"
        value={value}
        onChange={onChange}
        onType={() => {
          box.current?.focus();
        }}
      >
        {({ trigger, states }) => (
          <>
            <div className={styles['line']}>
              <textarea
                ref={box}
                id={id}
                className={`${styles['box'] ?? ''} ${styles['gives'] ?? ''}`}
                rows={2}
                value={value}
                onChange={(event) => {
                  onChange(event.target.value);
                }}
              />
              {trigger}
            </div>
            {states}
          </>
        )}
      </SayIt>
    </>
  );
}
