import { useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Segmented } from '../../ui/components/Tabs';
import type { ThemePreference } from '../../ui/theme';
import shell from '../shell.module.css';
import { useTheme } from '../theme';
import styles from './appearance.module.css';
import { Saved, useChanging } from './Saved';

const THEMES: readonly { id: ThemePreference; title: string }[] = [
  { id: 'light', title: 'Light' },
  { id: 'dark', title: 'Dark' },
  { id: 'system', title: 'System' },
];

/** Settings' "Appearance" (DESIGN 6): the theme, which the page takes as it's chosen. */
export function Appearance() {
  const { preference, choose } = useTheme();
  const [unsaved, setUnsaved] = useState(false);
  const changing = useChanging();
  // One that doesn't save says so only while it's the latest: a newer one says how it went itself.
  const latest = useRef(0);
  return (
    <section data-glide className={shell['section']} aria-labelledby="settings-appearance">
      <h2 id="settings-appearance" className={shell['sectionTitle']}>
        Appearance
      </h2>
      <p className={shell['sectionText']}>Light, dark, or whatever your computer is set to.</p>
      <div className={shell['besideControl']}>
        <Segmented
          label="Theme"
          options={THEMES}
          value={preference}
          onChange={(id) => {
            const theme = THEMES.find((option) => option.id === id);
            if (!theme) return;
            const mine = ++latest.current;
            setUnsaved(false);
            choose(theme.id).then(changing('theme'), () => {
              if (latest.current === mine) setUnsaved(true);
            });
          }}
        />
        <Saved of="theme" />
      </div>
      {unsaved && (
        <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
      )}
    </section>
  );
}
