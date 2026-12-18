import { useEffect, useId, useState } from 'react';
import { browser } from 'wxt/browser';
import type { SettingsRepository } from '../../storage/settings';
import styles from './finish-setup.module.css';
import { Button } from '../../ui/components/Button';
import { Segments } from '../../ui/components/Progress';
import {
  addressOf,
  NUMBERED,
  segmentsOn,
  stepOf,
  stepWords,
  unfinished,
  type NumberedStep,
  type StepId,
} from './steps';

/**
 * "Finish setting up" on the dashboard (SPEC 4.1): the onboarding steps the person hasn't finished,
 * each a link back to it. A short list, and nothing more: no nagging. Gone once onboarding is done.
 */
export function FinishSetup({ settings }: { settings: Pick<SettingsRepository, 'get'> }) {
  const heading = useId();
  const [left, setLeft] = useState<readonly NumberedStep[]>([]);
  useEffect(() => {
    void Promise.all([settings.get('onboardingCompletedAt'), settings.get('onboardingDone')])
      .then(([completed, done]) => {
        setLeft(completed === null ? unfinished(done) : []);
      })
      .catch(() => undefined);
  }, [settings]);

  if (left.length === 0) return null;
  return (
    <section className={styles['finish']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['title']}>
        Finish setting up
      </h2>
      <ul className={styles['steps']}>
        {left.map((step) => (
          <li key={step.id}>
            <a
              className={styles['step']}
              href={browser.runtime.getURL(`/onboarding.html#/${step.id}`)}
            >
              <span className={styles['words']}>{step.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Finish setting up" in the side panel (SPEC 4.1): one row at the foot of the panel's body, the
 * six steps' segments on it, which opens onboarding at the step the person left. Gone once
 * onboarding is done; the panel leaves it out while a form is open.
 */
export function FinishSetupInPanel({
  settings,
  open,
}: {
  settings: Pick<SettingsRepository, 'get'>;
  /** Opens onboarding at an address (`#/ai`). */
  open: (address: string) => void;
}) {
  const [left, setLeft] = useState<{ step: StepId; done: readonly string[] }>();
  useEffect(() => {
    void Promise.all([
      settings.get('onboardingCompletedAt'),
      settings.get('onboardingStep'),
      settings.get('onboardingDone'),
    ])
      .then(([completed, saved, done]) => {
        setLeft(
          completed === null ? { step: stepOf(`#/${saved ?? ''}`) ?? 'welcome', done } : undefined,
        );
      })
      .catch(() => undefined);
  }, [settings]);

  if (left === undefined) return null;
  const { step, done } = left;
  return (
    <div className={styles['foot']}>
      {/* The segments say where the person is to the eye; the step's words say it aloud, or,
          with none begun, how much there is. */}
      <Button
        variant="wide"
        aria-label={`Finish setting up, ${stepWords(step) ?? `${String(NUMBERED)} steps, a couple of minutes`}`}
        onPress={() => {
          open(addressOf(step));
        }}
      >
        Finish setting up
        <span className={styles['segments']}>
          <Segments states={segmentsOn(step, done)} />
        </span>
      </Button>
    </div>
  );
}
