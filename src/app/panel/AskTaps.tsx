import { useId, type Ref } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { ChipCheck } from '../../ui/components/ChipCheck';
import moment from '../../ui/components/moment.module.css';
import chips from '../../ui/components/tap-card.module.css';
import type { TapsRead } from './seen';
import { LONG_CHIP } from './TapCard';
import styles from './ask-taps.module.css';

/** Which taps go together on the card: their name, where they have one of their own. */
const groupsOf = ({ onResume, others }: TapsRead) =>
  [
    { name: 'On your resume', taps: onResume },
    { name: onResume.length === 0 ? undefined : 'Others they may look for', taps: others },
  ].filter(({ taps }) => taps.length > 0);

/**
 * What the person can tap on a question's own card (DESIGN 6, "Taps on a question's own card"):
 * what they likely want to know, then the taps their AI gave, those their resume shows first.
 * Several can be tapped, and none is tapped for them.
 */
export function AskTaps({
  taps,
  tapped,
  waits,
  late,
  onTap,
  ref,
}: {
  taps: TapsRead;
  tapped: ReadonlySet<string>;
  /** Whether nothing is tapped now: an answer is being written, or on its way into the form. */
  waits: boolean;
  /** Whether they came after the card did: they fade in, as what's under them moves. */
  late: boolean;
  onTap: (tap: string, on: boolean) => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const line = useId();
  const prefix = useId();
  const long = [...taps.onResume, ...taps.others].some((tap) => tap.length > LONG_CHIP);
  return (
    <div ref={ref} className={`${styles['taps'] ?? ''} ${late ? (moment['in'] ?? '') : ''}`.trim()}>
      <p id={line} className={styles['after']}>
        {taps.after === undefined ? '' : `They likely want to know ${taps.after}. `}
        Tap what’s true for you.
      </p>
      {groupsOf(taps).map(({ name, taps: group }, at) => {
        const label = name === undefined ? line : `${prefix}${String(at)}`;
        return (
          <div key={name ?? ''} className={styles['group']}>
            {name !== undefined && (
              <p id={label} className={styles['label']}>
                {name}
              </p>
            )}
            <ToggleButtonGroup
              selectionMode="multiple"
              selectedKeys={group.filter((tap) => tapped.has(tap))}
              isDisabled={waits}
              onSelectionChange={(keys) => {
                const changed = group.find((tap) => keys.has(tap) !== tapped.has(tap));
                if (changed !== undefined) onTap(changed, keys.has(changed));
              }}
              aria-labelledby={label}
              className={`${chips['chips'] ?? ''} ${styles['even'] ?? ''}`}
              data-long={long || undefined}
            >
              {group.map((tap) => (
                <ToggleButton key={tap} id={tap} className={chips['chip']}>
                  <ChipCheck />
                  {tap}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </div>
        );
      })}
    </div>
  );
}
