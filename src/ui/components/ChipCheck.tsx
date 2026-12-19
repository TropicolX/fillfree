import styles from './tap-card.module.css';

/**
 * A chip's check (DESIGN 5.4): always in the chip, unseen while it's off, so a press that ticks
 * the chip pops it in, and a chip shown ticked as its card opens has it there, still.
 */
export function ChipCheck() {
  return (
    <svg className={styles['check']} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
