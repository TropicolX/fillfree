import { useEffect, useState } from 'react';
import { DAILY_CAP, type Mode } from '../../agent/policy';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Radio, RadioGroup } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import shell from '../shell.module.css';
import { Saved, useChanging } from './Saved';
import styles from './applying.module.css';

/*
 * Settings' "Applying for you" (SPEC 4.9): how far fillfree goes when the person
 * lets it apply, and, where it submits for them, how many a day at most; and how many queued
 * applications it works on at once. Each takes effect from the next application it starts.
 */

export interface AgentSettings {
  mode: Mode;
  dailyCap: number;
  /** How many queued applications run at once, 1 to 3. */
  atOnce: number;
}

/** What the section reads and keeps. */
export interface AgentSettingsServices {
  read: () => Promise<AgentSettings>;
  chooseMode: (mode: Mode) => Promise<void>;
  setDailyCap: (cap: number) => Promise<void>;
  setAtOnce: (atOnce: number) => Promise<void>;
}

/** How many the queue applies to at once, as the person chooses it, with what each means. */
const PACES: readonly { atOnce: number; title: string; about: string }[] = [
  { atOnce: 1, title: 'One', about: 'Slowest, and the gentlest on your AI’s limits.' },
  { atOnce: 2, title: 'Two', about: 'fillfree’s usual pace.' },
  { atOnce: 3, title: 'Three', about: 'Quickest, where your AI keeps up.' },
];

/** Each mode, as the person chooses it, with what it means. */
const CHOICES: readonly { mode: Mode; title: string; about: string }[] = [
  {
    mode: 'review-every-step',
    title: 'Review every step',
    about:
      'It puts in what your profile and saved answers cover, then asks for your OK before each step.',
  },
  {
    mode: 'review-before-submit',
    title: 'Review before submit',
    about: 'It fills in the form, then stops at the submit button for you to check and submit.',
  },
  {
    mode: 'auto-submit',
    title: 'Submit for me',
    about:
      'It submits for you on Greenhouse, Lever, Ashby, Workable and Workday, up to your daily limit. Anywhere else, or when an answer isn’t from your profile or saved answers, it stops for you to submit.',
  },
];

const CAP_WRONG = `Enter a whole number from ${String(DAILY_CAP.least)} to ${String(DAILY_CAP.most)}.`;

/** The daily limit as typed, where it's one fillfree takes: a whole number from 1 to 50. */
export function capOf(typed: string): number | undefined {
  const words = typed.trim();
  if (!/^\d{1,3}$/.test(words)) return undefined;
  const cap = Number(words);
  return cap >= DAILY_CAP.least && cap <= DAILY_CAP.most ? cap : undefined;
}

export function ApplyingForYou({
  read,
  chooseMode,
  setDailyCap,
  setAtOnce,
}: AgentSettingsServices) {
  const [shown, setShown] = useState<AgentSettings | 'unread'>();
  const [typed, setTyped] = useState('');
  const [capWrong, setCapWrong] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const changing = useChanging();

  useEffect(() => {
    let live = true;
    read().then(
      (settings) => {
        if (!live) return;
        setShown(settings);
        setTyped(String(settings.dailyCap));
      },
      () => {
        if (live) setShown('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [read]);

  const choose = (mode: Mode) => {
    if (shown === undefined || shown === 'unread') return;
    const before = shown;
    setShown({ ...before, mode });
    setUnsaved(false);
    chooseMode(mode).then(changing('mode'), () => {
      setShown(before);
      setUnsaved(true);
    });
  };

  const pace = (atOnce: number) => {
    if (shown === undefined || shown === 'unread') return;
    const before = shown;
    setShown({ ...before, atOnce });
    setUnsaved(false);
    setAtOnce(atOnce).then(changing('at once'), () => {
      setShown(before);
      setUnsaved(true);
    });
  };

  const keepCap = () => {
    if (shown === undefined || shown === 'unread') return;
    const cap = capOf(typed);
    setCapWrong(cap === undefined);
    if (cap === undefined || cap === shown.dailyCap) return;
    const before = shown;
    setShown({ ...before, dailyCap: cap });
    setUnsaved(false);
    setDailyCap(cap).then(changing('daily limit'), () => {
      setShown(before);
      setTyped(String(before.dailyCap));
      setUnsaved(true);
    });
  };

  return (
    <section className={shell['section']} aria-labelledby="settings-applying">
      <h2 id="settings-applying" className={shell['sectionTitle']}>
        Applying for you
      </h2>
      <p className={shell['sectionText']}>
        When fillfree fills and answers an application with your AI, it goes as far as you choose.
      </p>
      {shown === 'unread' && (
        <Failure error={ERRORS.settingsRead} step="settings" className={styles['problem']} />
      )}
      {shown !== undefined && shown !== 'unread' && (
        <div className={styles['choices']}>
          <RadioGroup
            label="How far fillfree goes"
            value={shown.mode}
            onChange={(value) => {
              const chosen = CHOICES.find(({ mode }) => mode === value);
              if (chosen) choose(chosen.mode);
            }}
          >
            {CHOICES.map(({ mode, title, about }) => (
              <Radio key={mode} value={mode} description={about}>
                {title}
                {mode === shown.mode && <Saved of="mode" />}
              </Radio>
            ))}
          </RadioGroup>
          {shown.mode === 'auto-submit' && (
            <div className={styles['cap']}>
              <Field
                label="Daily limit"
                help={`From ${String(DAILY_CAP.least)} to ${String(DAILY_CAP.most)} applications a day.`}
                inputMode="numeric"
                value={typed}
                onChange={(value) => {
                  setTyped(value);
                  if (capWrong && capOf(value) !== undefined) setCapWrong(false);
                }}
                onBlur={keepCap}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') keepCap();
                }}
                action={
                  <span className={styles['besideBox']}>
                    <Saved of="daily limit" />
                  </span>
                }
                {...(capWrong ? { error: CAP_WRONG } : {})}
              />
            </div>
          )}
          <RadioGroup
            label="How many queued applications at once"
            value={String(shown.atOnce)}
            onChange={(value) => {
              const chosen = PACES.find(({ atOnce }) => String(atOnce) === value);
              if (chosen) pace(chosen.atOnce);
            }}
          >
            {PACES.map(({ atOnce, title, about }) => (
              <Radio key={atOnce} value={String(atOnce)} description={about}>
                {title}
                {atOnce === shown.atOnce && <Saved of="at once" />}
              </Radio>
            ))}
          </RadioGroup>
          {unsaved && (
            <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
          )}
        </div>
      )}
    </section>
  );
}
