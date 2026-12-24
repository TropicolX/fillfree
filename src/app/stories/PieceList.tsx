import { VisuallyHidden } from 'react-aria-components';
import { PIECE_NAMES, PIECES, type Piece } from '../../questions/gaps';
import moment from '../../ui/components/moment.module.css';
import styles from './stories.module.css';

/** How to add each part a story is missing: each is found in its words, so each is said there. */
const HOW: Readonly<Record<Piece, string>> = {
  situation: 'Tell it in your words.',
  part: 'Say what you did, with “I”.',
  ending: 'Say how it turned out.',
  number: 'Add a figure: how many, how much or how long. Rough is fine.',
};

/**
 * A story's four parts, each named as the side panel's story card names it: ticked where the story
 * has it, the first it's missing in the highlighter's yellow, as it needs them, and how to add each
 * it's missing.
 */
export function PieceList({
  has,
  live,
}: {
  has: ReadonlySet<Piece>;
  /**
   * For a story as it's told: the parts its box came with, so the check of one ticked since pops.
   * How to say each stays under it once it's ticked, so nothing moves as they type.
   */
  live?: ReadonlySet<Piece>;
}) {
  const first = PIECES.find((piece) => !has.has(piece));
  return (
    <ul className={styles['pieces']}>
      {PIECES.map((piece) => {
        const mark = has.has(piece) ? 'covered' : piece === first ? 'next' : 'open';
        const pops = mark === 'covered' && live !== undefined && !live.has(piece);
        return (
          <li key={piece} className={styles['piece']}>
            <span className={styles['marker']} data-mark={mark} aria-hidden="true">
              {mark === 'covered' && (
                <svg
                  className={`${styles['tick'] ?? ''} ${pops ? (moment['pop'] ?? '') : ''}`.trim()}
                  viewBox="0 0 24 24"
                  strokeWidth="3"
                >
                  <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span className={styles['pieceWords']}>
              <span>
                {PIECE_NAMES[piece]}
                <VisuallyHidden>{has.has(piece) ? ': it has it' : ': not yet'}</VisuallyHidden>
              </span>
              {(live !== undefined || !has.has(piece)) && (
                <span className={styles['meta']}>{HOW[piece]}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
