import type { RefObject } from 'react';
import { Form } from 'react-aria-components';
import { Button } from '../../ui/components/Button';
import { LineBox } from '../../ui/components/LineBox';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import styles from './three-taps.module.css';

/**
 * Their own words at a step that can be tapped (DESIGN 6, "Three taps"), typed or said: one line
 * under the choices, quieter than they are, that grows as it fills. Enter goes on with it, as its
 * button does where it has one.
 */
export function OwnLine({
  line,
  words,
  label,
  placeholder,
  isOpen = false,
  isDisabled = false,
  next,
  speech,
  onWords,
  onSend,
}: {
  line: RefObject<HTMLTextAreaElement | null>;
  words: string;
  /** The step it answers, as it's heard. */
  label: string;
  placeholder: string;
  /** Whether it's all there is at the step: room for a few lines. */
  isOpen?: boolean;
  isDisabled?: boolean;
  /** Its button's words, there once it has any of theirs; none where the card has its own. */
  next?: string;
  speech?: Speech | undefined;
  onWords: (words: string) => void;
  onSend: () => void;
}) {
  return (
    <Form
      className={styles['own'] ?? ''}
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <SayIt
        speech={speech}
        look="icon"
        isDisabled={isDisabled}
        value={words}
        onChange={onWords}
        onType={() => {
          line.current?.focus();
        }}
      >
        {({ trigger, states }) => (
          <>
            <div className={styles['line']}>
              <LineBox
                box={line}
                words={words}
                aria-label={label}
                className={styles['box'] ?? ''}
                data-open={isOpen || undefined}
                placeholder={placeholder}
                value={words}
                onChange={(event) => {
                  onWords(event.target.value);
                }}
              />
              {trigger}
            </div>
            {states}
          </>
        )}
      </SayIt>
      {next !== undefined && words.trim() !== '' && (
        <Button variant="secondary" type="submit">
          {next}
        </Button>
      )}
    </Form>
  );
}
