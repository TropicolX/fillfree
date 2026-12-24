import { useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Switch } from '../../ui/components/Choice';
import shell from '../shell.module.css';
import { Saved, useChanging } from './Saved';
import styles from './reminders.module.css';

/*
 * Settings' "Reminders" (SPEC 4.11; DESIGN 7, "Next steps, reminders and a weekly goal"): one
 * switch for the notification on the day a next step is due, kept as it's flipped. The time isn't
 * a setting: one fixed morning is predictable, and one thing fewer to decide.
 */

export interface ReminderServices {
  /** Whether reminders are on. */
  read: () => Promise<boolean>;
  /** Keeps them on, or off. */
  keep: (on: boolean) => Promise<unknown>;
}

export function Reminders({ read, keep }: ReminderServices) {
  const [on, setOn] = useState<boolean | 'unread'>();
  const [unsaved, setUnsaved] = useState(false);
  const changing = useChanging();
  // What's saved as far as the section knows, and the latest flip: a save that fails puts the
  // switch back to what last saved, and says so, only while its flip is still the latest.
  const kept = useRef(true);
  const latest = useRef(0);

  useEffect(() => {
    let live = true;
    read().then(
      (value) => {
        kept.current = value;
        if (live) setOn(value);
      },
      (error: unknown) => {
        logger.error('Settings: whether reminders are on couldn’t be read', error);
        if (live) setOn('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [read]);

  const flip = (next: boolean) => {
    const mine = ++latest.current;
    setOn(next);
    setUnsaved(false);
    const saved = changing('reminders');
    keep(next).then(
      () => {
        kept.current = next;
        saved();
      },
      (error: unknown) => {
        logger.error('Settings: reminders couldn’t be turned on or off', error);
        if (latest.current !== mine) return;
        setOn(kept.current);
        setUnsaved(true);
      },
    );
  };

  return (
    <section data-glide className={shell['section']} aria-labelledby="settings-reminders">
      <h2 id="settings-reminders" className={shell['sectionTitle']}>
        Reminders
      </h2>
      {on === 'unread' && (
        <Failure error={ERRORS.settingsRead} step="settings" className={styles['problem']} />
      )}
      {typeof on === 'boolean' && (
        <div className={styles['reminders']}>
          <Switch
            isSelected={on}
            onChange={flip}
            description="A browser notification at 9:00 on the day it’s due."
          >
            Remind me when a next step is due
            <Saved of="reminders" />
          </Switch>
          {unsaved && (
            <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
          )}
        </div>
      )}
    </section>
  );
}
