import { useId, useSyncExternalStore } from 'react';
import type { Mode } from '../../agent/policy';
import { figure } from '../../lib/written-in';
import type { ThemePreference } from '../../ui/theme';
import { SETTINGS_PARTS, settingsAt, type SettingsPart } from '../router';
import { useTheme } from '../theme';
import type { Standing } from './standing';
import styles from './part-tiles.module.css';

/*
 * Settings' parts, a tile each at the top of its page (DESIGN 7, "Settings in parts"): the part's
 * name and one line on how it stands now, so most of what someone comes to check is said before a
 * press. Links, as each part has an address of its own.
 */

const NAMES: Readonly<Record<SettingsPart, string>> = {
  ai: 'Your AI',
  applying: 'Applying',
  jobs: 'Jobs and reminders',
  privacy: 'Privacy and data',
  look: 'Look and help',
};

const GOES: Readonly<Record<Mode, string>> = {
  'review-every-step': 'Asks before each step',
  'review-before-submit': 'Stops before submitting',
  'auto-submit': 'Submits for you',
};

const LOOKS: Readonly<Record<ThemePreference, string>> = {
  light: 'Light',
  dark: 'Dark',
  system: 'Same as your computer',
};

const employersIn = (count: number) =>
  count === 0 ? 'No employers yet' : `${figure(count)} ${count === 1 ? 'employer' : 'employers'}`;

/** What `value` is said as, once it's read. */
const once = <T,>(value: T | undefined, words: (value: T) => string) =>
  value === undefined ? undefined : words(value);

/** One line on each part, undefined while what it says is still being read, or can't be. */
function useFacts(standing: Standing): Readonly<Record<SettingsPart, string | undefined>> {
  const ai = useSyncExternalStore(standing.ai.subscribe, standing.ai.value);
  const mode = useSyncExternalStore(standing.mode.subscribe, standing.mode.value);
  const employers = useSyncExternalStore(standing.employers.subscribe, standing.employers.value);
  const totals = useSyncExternalStore(standing.totals.subscribe, standing.totals.value);
  const { preference } = useTheme();
  return {
    ai: ai === null ? 'Not connected yet' : ai,
    applying: once(mode, (each) => GOES[each]),
    jobs: once(employers, employersIn),
    privacy: once(totals, (on) => `Anonymous totals ${on ? 'on' : 'off'}`),
    look: LOOKS[preference],
  };
}

export function PartTiles({ shown, standing }: { shown: SettingsPart; standing: Standing }) {
  const id = useId();
  const facts = useFacts(standing);
  const connected = useSyncExternalStore(standing.ai.subscribe, standing.ai.value);
  return (
    <nav aria-label="Parts of Settings">
      <ul className={styles['tiles']}>
        {SETTINGS_PARTS.map((part) => {
          const [name, fact, next] = [`${id}-${part}`, `${id}-${part}-now`, `${id}-${part}-next`];
          // The one thing to do on the page while there's no AI: marked as the stories' next is.
          const toDo = part === 'ai' && connected === null;
          return (
            <li key={part}>
              <a
                href={settingsAt(part)}
                className={styles['tile']}
                aria-current={part === shown ? 'page' : undefined}
                aria-labelledby={name}
                aria-describedby={toDo ? `${fact} ${next}` : fact}
                data-next={toDo || undefined}
              >
                <span id={name} className={styles['name']}>
                  {NAMES[part]}
                </span>
                <span id={fact} className={styles['fact']}>
                  {facts[part]}
                </span>
                {toDo && (
                  <span id={next} className={styles['next']}>
                    Next
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
