import type { StepState } from '../../ui/components/Progress';
import styles from './setup-fields.module.css';

/**
 * How far setup is, as its six steps' fields (DESIGN.md section 7, "Setup on their own paper"): each
 * step done is filled, this one is being filled, on the highlighter, and one to come, or passed
 * over, is an empty outline. `filling` is the step just finished, which fills the rest of its field.
 * It only repeats the words beside it, so screen readers skip it.
 */
export function SetupFields({
  states,
  filling,
  small = false,
}: {
  states: readonly StepState[];
  filling?: number | undefined;
  /** In a line of words, out of setup. */
  small?: boolean;
}) {
  return (
    <span className={styles['fields']} data-small={small || undefined} aria-hidden="true">
      {states.map((state, index) => (
        <i key={index} data-state={state} data-filling={index === filling ? '' : undefined} />
      ))}
    </span>
  );
}
