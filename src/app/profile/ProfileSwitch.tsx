import { useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../ui/components/Button';
import { Select } from '../../ui/components/Select';
import type { ProfileName } from './changes';
import { RenameProfile } from './RenameProfile';
import panel from './profile-panel.module.css';
import styles from './profiles-page.module.css';

/**
 * Which profile the page shows, and which one forms get (DESIGN.md section 7, "More than one
 * profile"). Showing one changes nothing else, so a form being filled from one isn't changed while
 * another is edited; "Use this one instead" makes the one shown the one forms get, and focus goes
 * back to the select once it's kept. "Rename" beside the select renames the one shown, and "Delete"
 * deletes it at once, with "Undo" on the toast that says so; "New profile", at the row's end, makes
 * another.
 */
export function ProfileSwitch({
  names,
  shown,
  inUse,
  onShow,
  onUse,
  onRename,
  onDelete,
  onNew,
}: {
  /** Every profile, in the order they were made. */
  names: readonly ProfileName[];
  shown: string;
  inUse: string;
  onShow: (profileId: string) => Promise<void>;
  /** Makes the one shown the one forms get; resolves true once it's kept. */
  onUse: () => Promise<boolean>;
  /** Gives the one shown a new name; rejects where it can't be kept. */
  onRename: (name: string) => Promise<void>;
  /** Deletes the one shown. */
  onDelete: () => Promise<void>;
  /** Opens "New profile". */
  onNew: () => void;
}) {
  const switcher = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState(false);
  const using = names.find(({ id }) => id === inUse)?.name ?? 'none of these';
  return (
    <div ref={switcher} className={styles['switch']}>
      <div className={styles['row']}>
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
        <div className={styles['actions']}>
          <div className={styles['manage']}>
            <AriaButton
              className={panel['fix']}
              onPress={() => {
                setRenaming(true);
              }}
            >
              Rename
            </AriaButton>
            <AriaButton
              className={panel['fix']}
              onPress={() => {
                void onDelete();
              }}
            >
              Delete
            </AriaButton>
          </div>
          <Button variant="secondary" onPress={onNew}>
            New profile
          </Button>
        </div>
      </div>
      <RenameProfile
        isOpen={renaming}
        name={names.find(({ id }) => id === shown)?.name ?? ''}
        others={names.filter(({ id }) => id !== shown).map(({ name }) => name)}
        onRename={async (name) => {
          await onRename(name);
          setRenaming(false);
        }}
        onClose={() => {
          setRenaming(false);
        }}
      />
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
