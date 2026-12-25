import { useEffect, useId, useRef, useState } from 'react';
import { DAILY_CAP, type Mode } from '../../agent/policy';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Radio, RadioGroup } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { useGlide } from '../../ui/components/Glide';
import { Segmented } from '../../ui/components/Tabs';
import shell from '../shell.module.css';
import { Saved, useChanging } from './Saved';
import styles from './applying.module.css';
import { SettingsSection } from './SettingsSection';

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

const AT_ONCE = 'How many queued applications at once';

/** How many the queue applies to at once, as the person chooses it, with what each means. */
const PACES: readonly { atOnce: number; id: string; title: string; about: string }[] = [
  { atOnce: 1, id: '1', title: 'One', about: 'Slowest, and the gentlest on your AI’s limits.' },
  { atOnce: 2, id: '2', title: 'Two', about: 'fillfree’s usual pace.' },
  { atOnce: 3, id: '3', title: 'Three', about: 'Quickest, where your AI keeps up.' },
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
  const paceId = useId();
  // What's saved as far as the section knows, and the latest change asked of each setting: a save
  // that fails puts its own setting back to what last saved, and says so, only while its change is
  // still the latest.
  const kept = useRef<AgentSettings>(undefined);
  const asked = useRef({ mode: 0, dailyCap: 0, atOnce: 0 });

  useEffect(() => {
    let live = true;
    read().then(
      (settings) => {
        if (!live) return;
        kept.current = { ...settings };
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

  useGlide();

  /** Shows a change to `setting` at once and keeps it, `of` its name for "Saved". */
  const change = <K extends keyof AgentSettings>(
    setting: K,
    to: AgentSettings[K],
    { keep, of }: { keep: (to: AgentSettings[K]) => Promise<void>; of: string },
  ) => {
    const mine = ++asked.current[setting];
    const put = (value: AgentSettings[K]) => {
      setShown((was) => (typeof was === 'object' ? { ...was, [setting]: value } : was));
    };
    put(to);
    setUnsaved(false);
    const saved = changing(of);
    keep(to).then(
      () => {
        if (kept.current) kept.current[setting] = to;
        saved();
      },
      () => {
        if (kept.current === undefined || asked.current[setting] !== mine) return;
        put(kept.current[setting]);
        if (setting === 'dailyCap') setTyped(String(kept.current.dailyCap));
        setUnsaved(true);
      },
    );
  };

  const keepCap = () => {
    if (shown === undefined || shown === 'unread') return;
    const cap = capOf(typed);
    setCapWrong(cap === undefined);
    if (cap === undefined || cap === shown.dailyCap) return;
    change('dailyCap', cap, { keep: setDailyCap, of: 'daily limit' });
  };

  return (
    <SettingsSection
      id="settings-applying"
      title="Applying for you"
      lead="When fillfree fills and answers an application with your AI, it goes as far as you choose."
    >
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
              if (chosen) change('mode', chosen.mode, { keep: chooseMode, of: 'mode' });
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
            <div data-glide data-opens data-fades-out className={styles['cap']}>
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
          <div data-glide className={styles['pace']}>
            <span className={styles['label']} aria-hidden="true">
              {AT_ONCE}
            </span>
            <div className={shell['besideControl']}>
              <Segmented
                label={AT_ONCE}
                options={PACES}
                value={String(shown.atOnce)}
                onChange={(value) => {
                  const chosen = PACES.find(({ id }) => id === value);
                  if (chosen) change('atOnce', chosen.atOnce, { keep: setAtOnce, of: 'at once' });
                }}
                describedBy={paceId}
              />
              <Saved of="at once" />
            </div>
            {/* What the one chosen means, said as it's chosen, as the pills carry only a number. */}
            <p id={paceId} className={styles['line']} aria-live="polite">
              {PACES.find(({ atOnce }) => atOnce === shown.atOnce)?.about}
            </p>
          </div>
          {unsaved && (
            <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
          )}
        </div>
      )}
    </SettingsSection>
  );
}
