import { useEffect } from 'react';
import { ToggleButton } from 'react-aria-components';
import { elsewhere } from './Pills';
import type { PillChoice } from './pill-choices';
import styles from './pills.module.css';

/**
 * Answers to a question with more than one, as the pill answers look (DESIGN 6, "Tick pills").
 * Each pill is a toggle, and so is its number key, anywhere on the page but in a field or an
 * overlay. A ticked one fills quickly and its check pops in, as a chip's does (DESIGN 5.4),
 * without the sweep a picked pill plays: ticking isn't the answer yet. They stay two to a row
 * whatever their length, a long one wrapping inside its pill.
 */
export function TickPills({
  choices,
  labelledBy,
  ticked,
  keys = true,
  onToggle,
}: {
  choices: readonly PillChoice[];
  /** The id of the question they answer. */
  labelledBy: string;
  /** The ones ticked, by their ids. */
  ticked: readonly string[];
  /** Whether number keys toggle, as they do unless these pills are a picture of ones left behind. */
  keys?: boolean;
  onToggle: (id: string) => void;
}) {
  useEffect(() => {
    if (!keys) return;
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
  }, [choices, onToggle, keys]);

  return (
    <div role="group" aria-labelledby={labelledBy} className={styles['pills']}>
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
              node?.setAttribute('aria-keyshortcuts', String(index + 1));
            }}
            onChange={() => {
              onToggle(id);
            }}
          >
            <span className={styles['face']}>
              <span className={styles['number']} aria-hidden="true">
                {index + 1}
              </span>
              <span className={styles['words']}>{words}</span>
              {/* There while it's off too, unseen, so a tick pops it in (DESIGN 5.4). */}
              <svg className={styles['check']} viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
          </ToggleButton>
        );
      })}
    </div>
  );
}
