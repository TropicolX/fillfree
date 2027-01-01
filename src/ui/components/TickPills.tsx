import { useEffect } from 'react';
import { ToggleButton } from 'react-aria-components';
import { elsewhere } from './Pills';
import type { PillChoice } from './pill-choices';
import styles from './pills.module.css';

/** There while it's off too, unseen, so a tick pops it in (DESIGN 5.4). */
const check = (
  <svg className={styles['check']} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/**
 * Answers to a question with more than one, as the pill answers look (DESIGN 6, "Tick pills").
 * Each pill is a toggle, and so is its number key, anywhere on the page but in a field or an
 * overlay. A ticked one fills quickly and its check pops in, as a chip's does (DESIGN 5.4),
 * without the sweep a picked pill plays: ticking isn't the answer yet. They stay two to a row
 * whatever their length, a long one wrapping inside its pill.
 *
 * Whole `sentences` are one a row, as a list to read: each with its box at its start, which says
 * more than one can be ticked, and no number, as nothing would say its key ticks it. A ticked one
 * keeps its own ground, as six filled ones would be all anybody saw.
 */
export function TickPills({
  choices,
  labelledBy,
  ticked,
  keys = true,
  sentences = false,
  onToggle,
}: {
  choices: readonly PillChoice[];
  /** The id of the question they answer. */
  labelledBy: string;
  /** The ones ticked, by their ids. */
  ticked: readonly string[];
  /** Whether number keys toggle, as they do unless these pills are a picture of ones left behind. */
  keys?: boolean;
  sentences?: boolean;
  onToggle: (id: string) => void;
}) {
  const hasKeys = keys && !sentences;
  useEffect(() => {
    if (!hasKeys) return;
    const toggleByNumber = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.isComposing || elsewhere(event.target) || !/^[1-9]$/.test(event.key)) return;
      const choice = choices[Number(event.key) - 1];
      if (choice === undefined) return;
      event.preventDefault();
      onToggle(choice.id);
    };
    document.addEventListener('keydown', toggleByNumber);
    return () => {
      document.removeEventListener('keydown', toggleByNumber);
    };
  }, [choices, onToggle, hasKeys]);

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={styles['pills']}
      data-stacked={sentences || undefined}
      data-sentences={sentences || undefined}
    >
      {choices.map(({ id, words }, index) => {
        const on = ticked.includes(id);
        return (
          <ToggleButton
            key={id}
            className={styles['pill']}
            data-ticks
            isSelected={on}
            // React Aria's buttons pass on only some aria attributes, and not this one.
            ref={(node) => {
              if (!sentences) node?.setAttribute('aria-keyshortcuts', String(index + 1));
            }}
            onChange={() => {
              onToggle(id);
            }}
          >
            <span className={styles['face']}>
              {sentences ? (
                <span className={styles['tick']} aria-hidden="true">
                  {check}
                </span>
              ) : (
                <span className={styles['number']} aria-hidden="true">
                  {index + 1}
                </span>
              )}
              <span className={styles['words']}>{words}</span>
              {!sentences && check}
            </span>
          </ToggleButton>
        );
      })}
    </div>
  );
}
