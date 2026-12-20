import { useId, type Ref } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { BankEntry } from '../../bank/entry';
import { PIECE_NAMES, PIECES, storyPieces, type Piece } from '../../questions/gaps';
import { Button } from '../../ui/components/Button';
import styles from './stories.module.css';

/** How to add each part a story is missing: each is found in its words, so each is said there. */
const HOW: Readonly<Record<Piece, string>> = {
  situation: 'Tell it in your words.',
  part: 'Say what you did, with “I”.',
  ending: 'Say how it turned out.',
  number: 'Add a figure: how many, how much or how long.',
};

/*
 * A story's four parts, beside it on its page (SPEC 4.14's strength bar, part by part; DESIGN 7):
 * each named as the side panel's story card names it, ticked where the story has it, the first it's
 * missing in the highlighter's yellow, as it needs them, and how to add each it's missing. Then
 * "Add to my story", which opens the editor in their words, where all four are found.
 */
export function StoryPieces({
  story,
  add,
  onAdd,
}: {
  story: Pick<BankEntry, 'words' | 'taps' | 'facts'>;
  /** "Add to my story", which focus comes back to as the editor closes. */
  add: Ref<HTMLButtonElement>;
  /** Opens the editor in their words. */
  onAdd: () => void;
}) {
  const heading = useId();
  const has = storyPieces(story);
  const first = PIECES.find((piece) => !has.has(piece));
  return (
    <section className={styles['part']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['title']}>
        Its four parts
      </h3>
      <ul className={styles['pieces']}>
        {PIECES.map((piece) => {
          const mark = has.has(piece) ? 'covered' : piece === first ? 'next' : 'open';
          return (
            <li key={piece} className={styles['piece']}>
              <span className={styles['marker']} data-mark={mark} aria-hidden="true">
                {mark === 'covered' && (
                  <svg className={styles['tick']} viewBox="0 0 24 24" strokeWidth="3">
                    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
              <span className={styles['pieceWords']}>
                <span>
                  {PIECE_NAMES[piece]}
                  <VisuallyHidden>{has.has(piece) ? ': it has it' : ': not yet'}</VisuallyHidden>
                </span>
                {!has.has(piece) && <span className={styles['meta']}>{HOW[piece]}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {first !== undefined && (
        <div className={styles['told']}>
          <Button variant="secondary" ref={add} onPress={onAdd}>
            Add to my story
          </Button>
        </div>
      )}
    </section>
  );
}
