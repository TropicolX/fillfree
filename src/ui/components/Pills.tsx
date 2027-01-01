import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { at, pickTime } from './moment';
import moment from './moment.module.css';
import { stacked, type PillChoice } from './pill-choices';
import styles from './pills.module.css';
import taking from './taking.module.css';

/**
 * Whether a key is meant for something else: a field being typed in, or an overlay or a widget
 * with keys of its own, such as a dialog, a sheet, a menu or a list box. A radio isn't typed in.
 */
export const elsewhere = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.closest(
      'input:not([type="radio"]), textarea, select, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [role="grid"]',
    ) !== null);

/**
 * One answer from a few, as big pills each with its number (SPEC 4.1, step 5). Pressing a pill
 * picks it, and so does its number key, anywhere on the page but in a field or an overlay, so
 * only one set of pills is on a page at a time. Picking is final, so these are buttons, not radios,
 * whose arrow keys would pick each one they passed. The answer being saved plays SPEC 4.1's small
 * moment: it fills from the left, and its check pops.
 *
 * Where a press moves the card on and nothing's saved first, the pills hold the pick themselves
 * (`holds`): the one pressed is seen taken, then handed on. A second press meanwhile does nothing.
 */
export function Pills({
  choices,
  labelledBy,
  picked,
  landing = false,
  holds = false,
  keys = true,
  sentences = false,
  onPick,
}: {
  choices: readonly PillChoice[];
  /** The id of the question they answer. */
  labelledBy: string;
  /** The one picked, shown filled with a check. */
  picked?: string | undefined;
  /** Whether the one picked was just picked, to be saved: it plays the small moment. */
  landing?: boolean;
  /** Whether a pick is held here till it's seen taken, where these go as it's handed on. */
  holds?: boolean;
  /** Whether number keys pick, as they do unless these pills are a picture of ones left behind. */
  keys?: boolean;
  /**
   * Whether each is a whole sentence, to be read and not glanced at: one a row, in the text's own
   * weight, and with no number, whose ring took a line's worth of its words. So no number key picks
   * one either, as nothing would say it does.
   */
  sentences?: boolean;
  onPick: (id: string) => void;
}) {
  const [held, setHeld] = useState<string>();
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(hold.current);
    },
    [],
  );
  const taken = held ?? picked;
  const lands = held !== undefined || landing;
  const pick = useCallback(
    (id: string) => {
      if (hold.current !== undefined) return;
      // With reduced motion it's filled at once, so it's handed on at once.
      const time = holds ? pickTime() : 0;
      if (time === 0) {
        onPick(id);
        return;
      }
      setHeld(id);
      hold.current = setTimeout(() => {
        hold.current = undefined;
        setHeld(undefined);
        onPick(id);
      }, time);
    },
    [holds, onPick],
  );
  const hasKeys = keys && !sentences;
  useEffect(() => {
    if (!hasKeys) return;
    const pickByNumber = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.isComposing || elsewhere(event.target) || !/^[1-9]$/.test(event.key)) return;
      const choice = choices[Number(event.key) - 1];
      if (choice === undefined) return;
      event.preventDefault();
      pick(choice.id);
    };
    document.addEventListener('keydown', pickByNumber);
    return () => {
      document.removeEventListener('keydown', pickByNumber);
    };
  }, [choices, pick, hasKeys]);

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={styles['pills']}
      data-stacked={sentences || stacked(choices) || undefined}
      data-sentences={sentences || undefined}
    >
      {choices.map(({ id, words, more, isQuiet = false }, index) => (
        <Button
          key={id}
          className={`${styles['pill'] ?? ''} ${lands && taken === id ? (taking['taking'] ?? '') : ''}`}
          data-picked={taken === id || undefined}
          data-quiet={isQuiet || undefined}
          data-landing={(lands && taken === id) || undefined}
          // React Aria's buttons pass on only some aria attributes, and not this one.
          ref={(node) => {
            if (!sentences) node?.setAttribute('aria-keyshortcuts', String(index + 1));
          }}
          onPress={() => {
            pick(id);
          }}
        >
          <span
            className={`${styles['face'] ?? ''} ${lands && taken === id ? (taking['letters'] ?? '') : ''}`}
          >
            {!sentences && (
              <span className={styles['number']} aria-hidden="true">
                {index + 1}
              </span>
            )}
            <span className={styles['words']}>
              {more === undefined ? (
                words
              ) : (
                <>
                  <span className={styles['name']}>{words}</span>{' '}
                  <span className={styles['more']}>{more}</span>
                </>
              )}
            </span>
            {taken === id && (
              <svg
                className={`${styles['check'] ?? ''} ${lands ? (moment['pop'] ?? '') : ''}`}
                viewBox="0 0 24 24"
                aria-hidden="true"
                {...(lands ? at(2) : {})}
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        </Button>
      ))}
    </div>
  );
}
