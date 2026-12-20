import { useEffect, useRef, useState } from 'react';
import { profileInUse } from '../answers';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { Highlighter, Lockup } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { CountUp } from '../../ui/components/CountUp';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import type { ResumeState } from './ResumeStep';
import { SoFar } from './SoFar';
import set from './you-are-set.module.css';
// The brand page's layout, the welcome's: the same surface, as the reference draws them both.
import styles from './welcome.module.css';
import { DOT } from '../../lib/text';

/** Their first name as they wrote it ("Ada" from "Ada Okafor"), or nothing. */
export const firstNameOf = (fullName: string): string => fullName.trim().split(/\s+/)[0] ?? '';

/** The noun for a count of answers, said for the number shown as it rolls. */
const answers = (count: number) => (count === 1 ? 'answer' : 'answers');

/** What follows the count and its noun. */
const afterAnswers = (count: number) =>
  count === 1 ? 'saved. you won’t type it again.' : 'saved. you won’t type these again.';

/** "38 answers saved. you won't type these again.", or nothing when none are saved. */
export function answersLine(count: number): string {
  if (count === 0) return '';
  return `${String(count)} ${answers(count)} ${afterAnswers(count)}`;
}

/** What setup gave fillfree, for the record beside the words: as So far takes it. */
export interface SetRecord {
  /** Left out where a read was still going when the record was read: it's shown as it goes. */
  resume?: ResumeState | undefined;
  ai?: string | undefined;
  /** Every answer saved, what they want next from the practice run among them. */
  answers: number;
  done: readonly string[];
}

/** The record when it can't be read: nothing given, so every row says "Not now". */
const NOTHING: SetRecord = { resume: { status: 'empty' }, answers: 0, done: [] };

/**
 * Onboarding's last screen (SPEC 4.1, screen 9): the brand surface again, with SPEC 4.1's biggest
 * moment. Their name as written ("you're set, Ada."), how many answers are saved, rolling up, a
 * line that fillfree asks before it works on a new site, and the way on, to the dashboard. Enter
 * goes there too. Beside the words, in the brand fields' slab, the record of what setup gave
 * fillfree, each row swept in on the highlighter (DESIGN 7, "So far").
 */
export function YouAreSet({
  settings,
  profiles,
  readRecord,
  resume,
  onDashboard,
}: {
  settings: Pick<SettingsRepository, 'get'>;
  profiles: Pick<ProfilesRepository, 'get'>;
  readRecord: () => Promise<SetRecord>;
  /** The resume as it's read now, for a record read while its read was still going. */
  resume: ResumeState;
  onDashboard: () => void;
}) {
  // Read before anything shows, so the moment plays with the screen, and every number is real.
  const [read, setRead] = useState<{ name: string; record: SetRecord }>();
  useEffect(() => {
    let open = true;
    const name = profileInUse({ settings, profiles })
      .then((profile) => firstNameOf(profile?.contact.fullName ?? ''))
      .catch(() => '');
    const record = readRecord().catch(() => NOTHING);
    void Promise.all([name, record]).then(([first, given]) => {
      if (open) setRead({ name: first, record: given });
    });
    return () => {
      open = false;
    };
  }, [settings, profiles, readRecord]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [read]);
  useEnterToContinue(onDashboard, read !== undefined);
  if (read === undefined) return null;
  const { record } = read;
  const line = answersLine(record.answers);
  return (
    <div className={styles['welcome']} data-surface="brand">
      <header className={styles['header']}>
        <Lockup />
        <span className={styles['tag']}>{`free${DOT}no account${DOT}your ai`}</span>
      </header>
      <div className={`${styles['stage'] ?? ''} ${set['centred'] ?? ''}`}>
        <main className={styles['main']}>
          <div className={styles['intro']}>
            <h1
              ref={heading}
              tabIndex={-1}
              className={`${styles['hero'] ?? ''} ${moment['up'] ?? ''}`}
            >
              you’re <Highlighter sweepAt={0}>{read.name === '' ? 'set.' : 'set,'}</Highlighter>
              {read.name === '' ? '' : ` ${read.name}.`}
            </h1>
            {line !== '' && (
              <p className={`${styles['lead'] ?? ''} ${moment['up'] ?? ''}`} {...at(1)}>
                {/* The number rolls up as the line comes in, so no wrong count stands to be read;
                  screen readers hear the line once, whole. */}
                <span aria-hidden="true" className={set['counted']}>
                  {/* Its noun is said for the number shown as it rolls: never "1 answers". */}
                  <CountUp to={record.answers} play startAt={1} noun={answers} />{' '}
                  {afterAnswers(record.answers)}
                </span>
                <span className={set['spoken']}>{line}</span>
              </p>
            )}
          </div>
          <div className={`${styles['start'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
            <div className={styles['actions']}>
              <Button variant="cta" onPress={onDashboard}>
                open the dashboard
              </Button>
            </div>
            <span className={styles['note']}>
              on a new site, fillfree asks before it does anything.
            </span>
          </div>
        </main>
        {/* It rises once the words and the button are in, as the drawing it stands for did. */}
        <div className={`${set['record'] ?? ''} ${moment['up'] ?? ''}`} {...at(3)}>
          <SoFar
            step="set"
            resume={record.resume ?? resume}
            ai={record.ai}
            answers={record.answers}
            done={record.done}
          />
        </div>
      </div>
    </div>
  );
}
