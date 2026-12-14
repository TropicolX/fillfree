import type { PlantedInstruction } from '../ai/planted-instructions';
import { plantedWords } from './feed/read-words';
import styles from './written-for-an-ai.module.css';

/** The most lines shown, as many as each place keeps. */
export const MOST_SHOWN = 3;

/**
 * Lines found written for an AI, shown and never followed (SPEC 2.4; DESIGN 6, "Lines written for
 * an AI"): a lead line, then each line once in curly quotes, in the muted small type. Nothing where
 * none was found.
 */
export function WrittenForAnAI({
  planted,
  read = true,
}: {
  planted: readonly PlantedInstruction[];
  /** Whether their AI has read where they're from: false says fillfree won't follow them. */
  read?: boolean;
}) {
  const sentences = [...new Set(planted.map(({ sentence }) => sentence))].slice(0, MOST_SHOWN);
  if (sentences.length === 0) return null;
  return (
    <div className={styles['planted']}>
      <p className={styles['line']}>{plantedWords(sentences.length, { read })}</p>
      {sentences.map((sentence) => (
        <p key={sentence} className={styles['line']}>
          “{sentence}”
        </p>
      ))}
    </div>
  );
}
