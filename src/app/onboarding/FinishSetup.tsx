import { Fragment, useEffect, useId, useState } from 'react';
import { Button } from 'react-aria-components';
import type { SettingsRepository } from '../../storage/settings';
import styles from './finish-setup.module.css';
import { ButtonLink } from '../../ui/components/Button';
import { Segments } from '../../ui/components/Progress';
import {
  addressOf,
  nextToFinish,
  segmentsOn,
  setupCount,
  stepOf,
  TO_DO,
  unfinished,
  type NumberedStep,
} from './steps';

type Settings = Pick<SettingsRepository, 'get'>;

/** What's left of setup: the step to do next, the others after it, and what's finished. */
interface Left {
  next: NumberedStep;
  rest: readonly NumberedStep[];
  done: readonly string[];
}

/** What's left of setup, read once; undefined while it's read, and once onboarding is done. */
function useLeft(settings: Settings): Left | undefined {
  const [left, setLeft] = useState<Left>();
  useEffect(() => {
    void Promise.all([
      settings.get('onboardingCompletedAt'),
      settings.get('onboardingStep'),
      settings.get('onboardingDone'),
    ])
      .then(([completed, saved, done]) => {
        const next =
          completed === null ? nextToFinish(stepOf(`#/${saved ?? ''}`), done) : undefined;
        setLeft(next && { next, rest: unfinished(done).filter(({ id }) => id !== next.id), done });
      })
      .catch(() => undefined);
  }, [settings]);
  return left;
}

/** The six segments, the next step's on the highlighter, and how far setup has come after them. */
function HowFar({ next, done }: Pick<Left, 'next' | 'done'>) {
  return (
    <>
      <span className={styles['segments']}>
        <Segments states={segmentsOn(next.id, done)} />
      </span>
      <span className={styles['counted']}>{setupCount(done)}</span>
    </>
  );
}

/** A row's chevron, pointing on. */
const chevron = (
  <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.5 6l6 6-6 6" />
  </svg>
);

/** "A, B and C". */
const joinedAt = (index: number, count: number) =>
  index === 0 ? '' : index === count - 1 ? ' and ' : ', ';

/**
 * "Finish setting up" on the dashboard (SPEC 4.1; DESIGN 7, "Finish setting up" on the Jobs page):
 * how far setup has come, the step to do next, and the others after it, each a link back to it. A
 * short list, and nothing more: no nagging. Gone once onboarding is done.
 */
export function FinishSetup({ settings }: { settings: Settings }) {
  const heading = useId();
  const left = useLeft(settings);
  if (left === undefined) return null;
  const { next, rest, done } = left;
  // On the extension's own page, so the address is the extension's onboarding.
  const into = (step: NumberedStep) => `/onboarding.html${addressOf(step.id)}`;
  return (
    <section className={styles['finish']} aria-labelledby={heading}>
      <div className={styles['head']}>
        <h2 id={heading} className={styles['title']}>
          Finish setting up
        </h2>
        <p className={styles['count']}>
          <HowFar next={next} done={done} />
        </p>
      </div>
      <div className={styles['ways']}>
        <ButtonLink variant="secondary" href={into(next)}>
          {TO_DO[next.id]}
          {chevron}
        </ButtonLink>
        {rest.length > 0 && (
          <p className={styles['then']}>
            Then{' '}
            {rest.map((step, index) => (
              <Fragment key={step.id}>
                {joinedAt(index, rest.length)}
                {/* A link in a line of words, highlighted itself when focused (DESIGN 6). */}
                <a className={styles['step']} href={into(step)}>
                  {step.name}
                </a>
              </Fragment>
            ))}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * "Finish setting up" in the side panel (SPEC 4.1; DESIGN 7): one row at the foot of the panel's
 * body, drawn as "Your search"'s rows are, which says the step to do next and how far setup has
 * come, and opens onboarding there. Gone once onboarding is done; the panel leaves it out while a
 * form is open.
 */
export function FinishSetupInPanel({
  settings,
  open,
}: {
  settings: Settings;
  /** Opens onboarding at an address (`#/ai`). */
  open: (address: string) => void;
}) {
  const left = useLeft(settings);
  if (left === undefined) return null;
  const { next, done } = left;
  return (
    <div className={styles['foot']}>
      {/* Its words are its name, a space between each line, the segments hidden from a screen
          reader. */}
      <Button
        className={styles['row']}
        onPress={() => {
          open(addressOf(next.id));
        }}
      >
        <span className={styles['kind']}>Finish setting up</span>{' '}
        <span className={styles['what']}>{TO_DO[next.id]}</span>{' '}
        <span className={styles['far']}>
          <HowFar next={next} done={done} />
        </span>
        {chevron}
      </Button>
    </div>
  );
}
