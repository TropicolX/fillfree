import { useEffect, useId, useState } from 'react';
import { browser } from 'wxt/browser';
import type { SettingsRepository } from '../../storage/settings';
import styles from './finish-setup.module.css';
import { Button } from '../../ui/components/Button';
import { addressOf, stepOf, stepWords, unfinished, type NumberedStep, type StepId } from './steps';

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
 * "Finish setting up" in the side panel (SPEC 4.1): where the person left onboarding, and a way back
 * to that same step. Gone once onboarding is done.
 */
export function FinishSetupInPanel({
  settings,
  open,
}: {
  settings: Pick<SettingsRepository, 'get'>;
  /** Opens onboarding at an address (`#/ai`). */
  open: (address: string) => void;
}) {
  const heading = useId();
  const [step, setStep] = useState<StepId>();
  useEffect(() => {
    void Promise.all([settings.get('onboardingCompletedAt'), settings.get('onboardingStep')])
      .then(([completed, saved]) => {
        setStep(completed === null ? (stepOf(`#/${saved ?? ''}`) ?? 'welcome') : undefined);
      })
      .catch(() => undefined);
  }, [settings]);

  if (step === undefined) return null;
  return (
    <section className={styles['panel']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['title']}>
        Finish setting up
      </h2>
      <p className={styles['where']}>{stepWords(step) ?? 'It takes a couple of minutes.'}</p>
      <Button
        variant="secondary"
        onPress={() => {
          open(addressOf(step));
        }}
      >
        Pick up where you left off
      </Button>
    </section>
  );
}
