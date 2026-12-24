import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { logger } from '../../lib/logger';
import type { SettingsRepository } from '../../storage/settings';
import styles from './finish-setup.module.css';
import { Button as PillButton, ButtonLink } from '../../ui/components/Button';
import { Segments } from '../../ui/components/Progress';
import {
  addressOf,
  NUMBERED_STEPS,
  nextToFinish,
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

/**
 * The six segments, each finished step's filled and the rest empty, and how far setup has come
 * after them. The bar counts what's done; the step to do next is named beside it, not marked in
 * it (DESIGN 7, "The body").
 */
function HowFar({ done }: Pick<Left, 'done'>) {
  return (
    <>
      <span className={styles['segments']}>
        <Segments
          states={NUMBERED_STEPS.map(({ id }) => (done.includes(id) ? 'done' : 'upcoming'))}
        />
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
          <HowFar done={done} />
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
 * come, and opens onboarding there; an × at its top right puts it away. Once they've used the
 * panel it's one line: its name, the way there, and how far. Gone once onboarding is done, or
 * once it's put away; the panel leaves it out while a form is open.
 */
export function FinishSetupInPanel({
  settings,
  open,
}: {
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  /** Opens onboarding at an address (`#/ai`). */
  open: (address: string) => void;
}) {
  const left = useLeft(settings);
  const [hidden, setHidden] = useState<boolean>();
  const [used, setUsed] = useState<boolean>();
  // Put away just now: the row gives way to a line with "Undo", until the panel shows another page.
  const [justHidden, setJustHidden] = useState(false);
  const [backFromUndo, setBackFromUndo] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  const hide = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Unread, it shows: put away is the person's choice, never what a failed read decides.
    void settings
      .get('setupHiddenInPanel')
      .then(setHidden)
      .catch((error: unknown) => {
        logger.error('Setup: couldn’t read whether the panel’s row was put away', error);
        setHidden(false);
      });
    void settings
      .get('formUsed')
      .then(setUsed)
      .catch((error: unknown) => {
        logger.error('Setup: couldn’t read whether the panel has been used', error);
        setUsed(false);
      });
  }, [settings]);
  // The keyboard keeps its place: on the line as the row goes, so it's read out, and back on the
  // × once Undo brings the row back.
  useEffect(() => {
    if (justHidden) line.current?.focus();
  }, [justHidden]);
  useEffect(() => {
    if (backFromUndo) hide.current?.focus();
  }, [backFromUndo]);

  const keep = (put: boolean) => {
    setHidden(put);
    setJustHidden(put);
    setBackFromUndo(!put);
    settings.set('setupHiddenInPanel', put).catch((error: unknown) => {
      logger.error('Setup: the panel’s row couldn’t be put away or back', error);
    });
  };

  if (left === undefined || hidden === undefined || used === undefined) return null;
  if (justHidden) {
    return (
      <div className={styles['foot']}>
        <p role="status" ref={line} tabIndex={-1} className={styles['putAway']}>
          Hidden here. It’s still on the Jobs page.{' '}
          <PillButton
            variant="link"
            inLine
            onPress={() => {
              keep(false);
            }}
          >
            Undo
          </PillButton>
        </p>
      </div>
    );
  }
  if (hidden) return null;
  const { next, done } = left;
  const putAway = (
    <Button
      ref={hide}
      className={styles['hide']}
      aria-label="Hide Finish setting up"
      onPress={() => {
        keep(true);
      }}
    >
      <svg viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
        <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeLinecap="round" />
      </svg>
    </Button>
  );
  if (used) {
    return (
      <div className={styles['foot']}>
        <div className={`${styles['box'] ?? ''} ${styles['line'] ?? ''}`}>
          <PillButton
            variant="link"
            inLine
            onPress={() => {
              open(addressOf(next.id));
            }}
          >
            Finish setting up
          </PillButton>
          <span className={styles['counted']}>{setupCount(done)}</span>
          {putAway}
        </div>
      </div>
    );
  }
  return (
    <div className={styles['foot']}>
      <div className={styles['box']}>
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
            <HowFar done={done} />
          </span>
        </Button>
        {putAway}
      </div>
    </div>
  );
}
