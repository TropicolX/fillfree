import { useRef } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Select } from '../../ui/components/Select';
import type { ProfileName } from './changes';
import panel from './profile-panel.module.css';
import styles from './profiles-page.module.css';

/**
 * Which profile the page shows, and which one forms get (DESIGN.md section 7, "More than one
 * profile"). Showing one changes nothing else, so a form being filled from one isn't changed while
 * another is edited; "Use this one instead" makes the one shown the one forms get, and focus goes
 * back to the select once it's kept.
 */
export function ProfileSwitch({
  names,
  shown,
  inUse,
  onShow,
  onUse,
}: {
  /** Every profile, in the order they were made. */
  names: readonly ProfileName[];
  shown: string;
  inUse: string;
  onShow: (profileId: string) => Promise<void>;
  /** Makes the one shown the one forms get; resolves true once it's kept. */
  onUse: () => Promise<boolean>;
}) {
  const switcher = useRef<HTMLDivElement>(null);
  const using = names.find(({ id }) => id === inUse)?.name ?? 'none of these';
  return (
    <div ref={switcher} className={styles['switch']}>
      <div className={styles['choose']}>
        <Select
          label="Profile"
          options={names.map(({ id, name }) => ({ id, label: name }))}
          value={shown}
          onChange={(key) => {
            if (typeof key === 'string' && key !== shown) void onShow(key);
          }}
        />
      </div>
      <p className={styles['formsGet']} aria-live="polite">
        {shown === inUse ? (
          'Forms get this one.'
        ) : (
          <>
            {`Forms get ${using}. `}
            <AriaButton
              className={panel['fix']}
              onPress={() => {
                void onUse().then((kept) => {
                  if (kept) switcher.current?.querySelector<HTMLElement>('button')?.focus();
                });
              }}
            >
              Use this one instead
            </AriaButton>
          </>
        )}
      </p>
    </div>
  );
}
