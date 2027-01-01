import { Button as PlainButton } from 'react-aria-components';
import story from './story-card.module.css';
import styles from './three-taps.module.css';

const check = (
  <svg className={story['check']} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * What they've given at the steps before the one they're at (DESIGN 6, "Three taps"), a line each,
 * and the way back to it: what they said, or the step's own question where they passed it.
 */
export function Taken<Id extends string | number>({
  label,
  steps,
  onGoTo,
}: {
  label: string;
  steps: readonly { id: Id; prompt: string; words: string | undefined }[];
  onGoTo: (id: Id) => void;
}) {
  return (
    <ul className={styles['taken']} aria-label={label}>
      {steps.map(({ id, prompt, words }) => (
        <li key={id}>
          <PlainButton
            className={styles['took'] ?? ''}
            data-passed={words === undefined || undefined}
            onPress={() => {
              onGoTo(id);
            }}
          >
            <span className={styles['mark']} aria-hidden="true">
              {words === undefined ? null : check}
            </span>
            <span className={styles['words']}>{words ?? prompt}</span>
            <span className={styles['change']}>{words === undefined ? 'Answer' : 'Change'}</span>
          </PlainButton>
        </li>
      ))}
    </ul>
  );
}
