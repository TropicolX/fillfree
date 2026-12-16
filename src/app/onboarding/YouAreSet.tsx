import { useEffect, useRef, useState } from 'react';
import type { BankRepository } from '../../bank/repository';
import { profileInUse } from '../answers';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { apostrophesApart } from '../../ui/components/Apostrophe';
import { Highlighter, Lockup } from '../../ui/components/Brand';
import { BrandFields } from '../../ui/components/BrandFields';
import { Button } from '../../ui/components/Button';
import { CountUp } from '../../ui/components/CountUp';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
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

/**
 * Onboarding's last screen (SPEC 4.1, screen 9): the brand surface again, with SPEC 4.1's biggest
 * moment. Their name as written ("you're set, Ada."), how many answers are saved, rolling up, a
 * line that fillfree asks before it works on a new site, and the way on, to the dashboard. Enter
 * goes there too.
 */
export function YouAreSet({
  settings,
  profiles,
  bank,
  onDashboard,
}: {
  settings: Pick<SettingsRepository, 'get'>;
  profiles: Pick<ProfilesRepository, 'get'>;
  bank: Pick<BankRepository, 'onShelf'>;
  onDashboard: () => void;
}) {
  // Read before anything shows, so the moment plays with the screen, and every number is real.
  const [read, setRead] = useState<{ name: string; answers: number }>();
  useEffect(() => {
    let open = true;
    const name = profileInUse({ settings, profiles })
      .then((profile) => firstNameOf(profile?.contact.fullName ?? ''))
      .catch(() => '');
    // Every answer saved: the ones that never get guessed, and what they want next, which practice
    // done calls saved for next time too.
    const answers = Promise.all([bank.onShelf('answers'), bank.onShelf('why')])
      .then(([standing, why]) => standing.length + why.length)
      .catch(() => 0);
    void Promise.all([name, answers]).then(([first, count]) => {
      if (open) setRead({ name: first, answers: count });
    });
    return () => {
      open = false;
    };
  }, [settings, profiles, bank]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [read]);
  useEnterToContinue(onDashboard, read !== undefined);
  if (read === undefined) return null;
  const line = answersLine(read.answers);
  return (
    <div className={styles['welcome']} data-surface="brand">
      <BrandFields celebrating />
      <header className={styles['header']}>
        <Lockup />
        <span className={styles['tag']}>{`free${DOT}no account${DOT}your ai`}</span>
      </header>
      <main className={`${styles['main'] ?? ''} ${set['centred'] ?? ''}`}>
        <div className={styles['intro']}>
          <h1
            ref={heading}
            tabIndex={-1}
            className={`${styles['hero'] ?? ''} ${moment['up'] ?? ''}`}
          >
            {apostrophesApart('you’re')}{' '}
            <Highlighter sweepAt={0}>{read.name === '' ? 'set.' : 'set,'}</Highlighter>
            {read.name === '' ? '' : apostrophesApart(` ${read.name}.`)}
          </h1>
          {line !== '' && (
            <p className={`${styles['lead'] ?? ''} ${moment['up'] ?? ''}`} {...at(1)}>
              {/* The number rolls up as the line comes in, so no wrong count stands to be read;
                  screen readers hear the line once, whole. */}
              <span aria-hidden="true" className={set['counted']}>
                {/* Its noun is said for the number shown as it rolls: never "1 answers". */}
                <CountUp to={read.answers} play startAt={1} noun={answers} />{' '}
                {afterAnswers(read.answers)}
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
    </div>
  );
}
