import { useEffect } from 'react';
import { Button } from 'react-aria-components';
import { at } from './moment';
import moment from './moment.module.css';
import { stacked, type PillChoice } from './pill-choices';
import styles from './pills.module.css';

/**
 * Whether a key is meant for something else: a field being typed in, or an overlay or a widget
 * with keys of its own, such as a dialog, a sheet, a menu or a list box.
 */
export const elsewhere = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.closest(
      'input, textarea, select, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [role="grid"]',
    ) !== null);

/**
 * One answer from a few, as big pills each with its number (SPEC 4.1, step 5). Pressing a pill
 * picks it, and so does its number key, anywhere on the page but in a field or an overlay, so
 * only one set of pills is on a page at a time. Picking is final, so these are buttons, not radios,
 * whose arrow keys would pick each one they passed. The answer being saved plays SPEC 4.1's small
 * moment: it fills from the left, and its check pops.
 */
export function Pills({
  choices,
  labelledBy,
  picked,
  landing = false,
  keys = true,
  onPick,
}: {
  choices: readonly PillChoice[];
  /** The id of the question they answer. */
  labelledBy: string;
  /** The one picked, shown filled with a check. */
  picked?: string | undefined;
  /** Whether the one picked was just picked, to be saved: it plays the small moment. */
  landing?: boolean;
  /** Whether number keys pick, as they do unless these pills are a picture of ones left behind. */
  keys?: boolean;
  onPick: (id: string) => void;
}) {
  useEffect(() => {
    if (!keys) return;
    const pickByNumber = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.isComposing || elsewhere(event.target) || !/^[1-9]$/.test(event.key)) return;
      const choice = choices[Number(event.key) - 1];
      if (choice === undefined) return;
      event.preventDefault();
      onPick(choice.id);
    };
    document.addEventListener('keydown', pickByNumber);
    return () => {
      document.removeEventListener('keydown', pickByNumber);
    };
  }, [choices, onPick, keys]);

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={styles['pills']}
      data-stacked={stacked(choices) || undefined}
    >
      {choices.map(({ id, words }, index) => (
        <Button
          key={id}
          className={styles['pill']}
          data-picked={picked === id || undefined}
          data-landing={(landing && picked === id) || undefined}
          // React Aria's buttons pass on only some aria attributes, and not this one.
          ref={(node) => {
            node?.setAttribute('aria-keyshortcuts', String(index + 1));
          }}
          onPress={() => {
            onPick(id);
          }}
        >
          <span className={styles['number']} aria-hidden="true">
            {index + 1}
          </span>
          <span className={styles['words']}>{words}</span>
          {picked === id && (
            <svg
              className={`${styles['check'] ?? ''} ${landing ? (moment['pop'] ?? '') : ''}`}
              viewBox="0 0 24 24"
              aria-hidden="true"
              {...(landing ? at(2) : {})}
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </Button>
      ))}
    </div>
  );
}
