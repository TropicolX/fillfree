import { useSyncExternalStore } from 'react';
import type { Mode } from '../../agent/policy';
import { capitalized } from '../../lib/text';
import { figure } from '../../lib/written-in';
import type { ThemePreference } from '../../ui/theme';
import { EVERYWHERE, NOWHERE_SAID } from '../../job-board/places';
import { placesWords, theirOwn } from '../feed/board-places';
import { SETTINGS_PARTS, settingsAt, type SettingsPart } from '../router';
import { useTheme } from '../theme';
import type { AiStanding, Standing } from './standing';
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

/** The places whose jobs they see, on a tile's one line: more than one country is a count. */
const placesIn = (places: readonly string[]) => {
  const named = theirOwn(places).filter((id) => id !== NOWHERE_SAID).length;
  const all = places.includes(EVERYWHERE) ? 'all but ' : '';
  if (named > 1) return `${all}${figure(named)} countries`;
  return named === 1 && all !== '' ? 'all but one country' : placesWords(places);
};

/** Where their jobs come from: the job board, or with it off, the employers in their feed. */
const jobsFrom = ({ places, employers }: { places: readonly string[]; employers: number }) => {
  if (places.length > 0) return capitalized(placesIn(places));
  if (employers === 0) return 'No employers yet';
  return `${figure(employers)} ${employers === 1 ? 'employer' : 'employers'}`;
};

const aiWords = (ai: AiStanding): string => {
  switch (ai.is) {
    case 'in-use':
      return ai.name;
    case 'signed-out':
      return 'Signed out';
    case 'none':
      return 'Not connected yet';
  }
};

/** What `value` is said as, once it's read. */
const once = <T,>(value: T | undefined, words: (value: T) => string) =>
  value === undefined ? undefined : words(value);

/** One line on each part, undefined while what it says is still being read, or can't be. */
function useFacts(standing: Standing): Readonly<Record<SettingsPart, string | undefined>> {
  const ai = useSyncExternalStore(standing.ai.subscribe, standing.ai.value);
  const mode = useSyncExternalStore(standing.mode.subscribe, standing.mode.value);
  const jobs = useSyncExternalStore(standing.jobs.subscribe, standing.jobs.value);
  const totals = useSyncExternalStore(standing.totals.subscribe, standing.totals.value);
  const { preference } = useTheme();
  return {
    ai: once(ai, aiWords),
    applying: once(mode, (each) => GOES[each]),
    jobs: once(jobs, jobsFrom),
    privacy: once(totals, (on) => `Anonymous totals ${on ? 'on' : 'off'}`),
    look: LOOKS[preference],
  };
}

export function PartTiles({ shown, standing }: { shown: SettingsPart; standing: Standing }) {
  const facts = useFacts(standing);
  const ai = useSyncExternalStore(standing.ai.subscribe, standing.ai.value);
  return (
    <nav aria-label="Parts of Settings">
      <ul className={styles['tiles']}>
        {SETTINGS_PARTS.map((part) => {
          // The one thing to do on the page while there's no AI to use: marked as the stories' next is.
          const toDo = part === 'ai' && ai !== undefined && ai.is !== 'in-use';
          return (
            <li key={part}>
              <a
                href={settingsAt(part)}
                className={styles['tile']}
                aria-current={part === shown ? 'page' : undefined}
                data-next={toDo || undefined}
              >
                {/* All of what it shows is its name, so it can be asked for by any of it; the
                    spaces are only heard, as each has a line of its own. */}
                <span className={styles['name']}>{NAMES[part]}</span>{' '}
                <span className={styles['fact']}>{facts[part]}</span>
                {toDo && (
                  <>
                    {' '}
                    <span className={styles['next']}>Next</span>
                  </>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
