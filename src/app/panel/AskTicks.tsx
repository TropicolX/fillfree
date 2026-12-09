import { useState, type ReactNode } from 'react';
import type { FieldOption } from '../../page/snapshot/fields';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { Checkbox } from '../../ui/components/Choice';
import type { Ask } from './cards';
import styles from './ask-card.module.css';

/** The boxes a group's tick says it holds, as the page's script tells them: a line each. */
export const tickedIn = (given: string): string[] => given.split('\n').filter(Boolean);

/** Names in a sentence: “Radar”, “Sonar” and “Paper charts”. */
const listed = (names: readonly string[]): string =>
  // British English, for the list with no comma before its "and", as the rest of the panel writes.
  new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(names.map((name) => `“${name}”`));

interface AskTicksProps {
  ask: Extract<Ask, { with: 'tick' | 'ticks' }>;
  /** The ID of the card's question, which names the group of boxes. */
  asked: string;
  /** Why the question is theirs, said under the answers where the card has it to say. */
  why: string;
  /** Whether an answer is on its way into the form: the card takes no other meanwhile. */
  going: boolean;
  /** "Skip", or the way to keep a tick gone back to. */
  skip: ReactNode;
  /** What the tick gone back to holds, where this is one: the card offers to take it back. */
  given?: string;
  /** Ticks the box on the page, or the boxes named of the group. */
  onTick: (boxes?: readonly FieldOption[]) => void;
  /** Unticks the tick gone back to, so its question is asked afresh. */
  onUntick: () => void;
}

/**
 * What a card for a box to tick holds under its question (SPEC 4.7: a form's checkboxes). A lone
 * box is the form's own sentence, a consent say, and one button ticks it on the page. A group is
 * ticked here, as many as apply, and sent together. A tick gone back to is taken back, not
 * changed: the card says what was ticked and offers to untick it, and its question is then
 * asked afresh.
 */
export function AskTicks({ ask, asked, why, going, skip, given, onTick, onUntick }: AskTicksProps) {
  // The boxes ticked on the card so far, by their place among the group's.
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const on = ask.with === 'tick' && ask.of === 'switch';

  if (given !== undefined) {
    const boxes = ask.with === 'ticks' ? tickedIn(given) : [];
    const several = boxes.length > 1;
    const said =
      ask.with === 'tick'
        ? on
          ? 'You turned this on. Turn it off, or keep it.'
          : 'You ticked this box. Untick it, or keep it.'
        : `You ticked ${listed(boxes)}. Untick ${several ? 'them' : 'it'} to choose again, or keep ${several ? 'them' : 'it'}.`;
    return (
      <>
        <div className={card['answers']}>
          <Button variant="answer" isDisabled={going} onPress={onUntick}>
            {on ? 'Turn it off' : several ? 'Untick them' : 'Untick it'}
          </Button>
        </div>
        <p className={card['caption']}>{said}</p>
        <div className={styles['foot']}>{skip}</div>
      </>
    );
  }

  if (ask.with === 'tick') {
    return (
      <>
        <div className={card['answers']}>
          <Button
            variant="answer"
            isDisabled={going}
            onPress={() => {
              onTick();
            }}
          >
            {on ? 'Turn this on' : 'Tick this box'}
          </Button>
        </div>
        {why !== '' && <p className={card['caption']}>{why}</p>}
        <div className={styles['foot']}>{skip}</div>
      </>
    );
  }

  return (
    <form
      className={styles['answer']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // Named as the form orders them, whatever order they were ticked in.
        const boxes = ask.choices.filter((_, index) => ticked.has(index));
        if (boxes.length > 0) onTick(boxes);
      }}
    >
      <div role="group" aria-labelledby={asked} className={styles['boxes']}>
        {ask.choices.map((choice, index) => (
          <Checkbox
            // A form may word two boxes alike, so each is told apart by its place.
            key={index}
            isSelected={ticked.has(index)}
            isDisabled={going}
            onChange={(now) => {
              setTicked((before) => {
                const next = new Set(before);
                if (now) next.add(index);
                else next.delete(index);
                return next;
              });
            }}
          >
            {choice.label}
          </Checkbox>
        ))}
      </div>
      {why !== '' && <p className={card['caption']}>{why}</p>}
      <div className={styles['foot']}>
        <Button variant="primary" type="submit" isDisabled={going || ticked.size === 0}>
          Fill it in
        </Button>
        {skip}
      </div>
    </form>
  );
}
