import { Fragment, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, VisuallyHidden } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { SettingsRepository } from '../../storage/settings';
import styles from './finish-setup.module.css';
import { Button as PillButton, ButtonLink } from '../../ui/components/Button';
import { StepMarker } from '../../ui/components/Progress';
import { live } from '../live';
import { SetupFields } from './SetupFields';
import {
  addressOf,
  NUMBERED_STEPS,
  nextToFinish,
  setupCount,
  stepOf,
  TO_DO,
  unfinished,
  WHAT_FOR,
  type NumberedStep,
} from './steps';

type Settings = Pick<SettingsRepository, 'get'>;

/** What's left of setup: the step to do next, the others after it, and what's finished. */
interface Left {
  next: NumberedStep;
  rest: readonly NumberedStep[];
  done: readonly string[];
}

/** What's left of setup as it's kept: nothing once onboarding is done. */
async function leftOf(settings: Settings): Promise<Left | undefined> {
  const [completed, saved, done] = await Promise.all([
    settings.get('onboardingCompletedAt'),
    settings.get('onboardingStep'),
    settings.get('onboardingDone'),
  ]);
  const next = completed === null ? nextToFinish(stepOf(`#/${saved ?? ''}`), done) : undefined;
  return next && { next, rest: unfinished(done).filter(({ id }) => id !== next.id), done };
}

/**
 * What's left of setup, kept up to date as a step is finished in another tab; undefined while it's
 * first read, and once onboarding is done.
 */
function useLeft(settings: Settings): Left | undefined {
  const left = useMemo(() => live<Left | undefined>(() => leftOf(settings), undefined), [settings]);
  return useSyncExternalStore(left.subscribe, left.value);
}

/** Setup's six fields as they are out of setup: what's done filled, and the rest empty. */
const statesOf = (done: readonly string[]) =>
  NUMBERED_STEPS.map(({ id }) => (done.includes(id) ? ('done' as const) : ('upcoming' as const)));

/**
 * Setup's six fields, each finished step's filled and the rest empty, and how far setup has come
 * after them. They count what's done; the step to do next is named beside it, not marked in
 * it (DESIGN 7, "The body").
 */
function HowFar({ done }: Pick<Left, 'done'>) {
  return (
    <>
      <span className={styles['fields']}>
        <SetupFields states={statesOf(done)} small />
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

/** The steps after the next one, each a link back to it: "Then Answer once, Pin it and …". */
function Then({
  rest,
  into,
  id,
}: Pick<Left, 'rest'> & { into: (step: NumberedStep) => string; id?: string }) {
  return (
    <p id={id} className={styles['then']}>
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
  );
}

/**
 * "Finish setting up" on the dashboard (SPEC 4.1; DESIGN 7, "Finish setting up" on the Jobs page):
 * how far setup has come, the step to do next, and the others after it, each a link back to it. A
 * short list, and nothing more: no nagging. As a `line`, over a page with something on it, the
 * others are a press away. Gone once onboarding is done.
 */
export function FinishSetup({ settings, line = false }: { settings: Settings; line?: boolean }) {
  const heading = useId();
  const others = useId();
  const left = useLeft(settings);
  const [open, setOpen] = useState(false);
  if (left === undefined) return null;
  const { next, rest, done } = left;
  // On the extension's own page, so the address is the extension's onboarding.
  const into = (step: NumberedStep) => `/onboarding.html${addressOf(step.id)}`;
  const head = (
    <div className={styles['head']}>
      <h2 id={heading} className={styles['title']}>
        Finish setting up
      </h2>
      <p className={styles['count']}>
        <HowFar done={done} />
      </p>
      {line && rest.length > 0 && (
        <PillButton
          variant="link"
          inLine
          aria-expanded={open}
          {...(open && { 'aria-controls': others })}
          onPress={() => {
            setOpen(!open);
          }}
        >
          {open ? 'Hide the rest' : 'Show the rest'}
        </PillButton>
      )}
    </div>
  );
  const first = (
    <ButtonLink variant="secondary" href={into(next)}>
      {TO_DO[next.id]}
      {chevron}
    </ButtonLink>
  );
  if (line) {
    return (
      <section className={styles['strip']} aria-labelledby={heading}>
        {head}
        {first}
        {open && rest.length > 0 && <Then rest={rest} into={into} id={others} />}
      </section>
    );
  }
  return (
    <section className={styles['finish']} aria-labelledby={heading}>
      {head}
      <div className={styles['ways']}>
        {first}
        {rest.length > 0 && <Then rest={rest} into={into} />}
      </div>
    </section>
  );
}

/**
 * Setup's six steps, in order: one done ticked, the one to do next on the highlighter with what
 * it's for, the rest numbered, each not done a button that opens onboarding there. One finished
 * while they're shown has its check pop in.
 */
function SetupSteps({
  next,
  done,
  open,
}: Pick<Left, 'next' | 'done'> & { open: (address: string) => void }) {
  const [before] = useState(done);
  return (
    <ol className={styles['steps']}>
      {NUMBERED_STEPS.map(({ id }) => {
        if (done.includes(id)) {
          return (
            <li key={id} className={`${styles['way'] ?? ''} ${styles['done'] ?? ''}`}>
              <StepMarker state="done" pop={!before.includes(id)} />
              <span>
                {TO_DO[id]}
                <VisuallyHidden>, done</VisuallyHidden>
              </span>
            </li>
          );
        }
        const first = id === next.id;
        return (
          <li key={id}>
            <Button
              className={styles['way'] ?? ''}
              data-next={first || undefined}
              onPress={() => {
                open(addressOf(id));
              }}
            >
              <StepMarker state={first ? 'current' : 'upcoming'} />
              {/* Its words are its name, a space between its lines. */}
              <span className={styles['words']}>
                <span className={styles['what']}>{TO_DO[id]}</span>
                <VisuallyHidden>, {first ? 'next' : 'to do'}</VisuallyHidden>
                {first && (
                  <>
                    {' '}
                    <span className={styles['for']}>{WHAT_FOR[id]}</span>
                  </>
                )}
              </span>
              {chevron}
            </Button>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * "Finish setting up" in the side panel (SPEC 4.1; DESIGN 7, "The panel away from a job has
 * something to do"). With the panel `alone`, away from a job, it's setup's six steps, as "Your
 * search" is drawn: its label, how far it's come, and its rows. Beside a page with something of
 * its own to do, or once they've used the panel, it's one line at the foot: its name, the way to
 * the step to do next, and how far. An × puts either away. Gone once onboarding is done, or once
 * it's put away; the panel leaves it out while a form is open.
 */
export function FinishSetupInPanel({
  settings,
  open,
  alone,
}: {
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  /** Opens onboarding at an address (`#/ai`). */
  open: (address: string) => void;
  /** Whether the panel is away from a job, with nothing of the page's to do. */
  alone: boolean;
}) {
  const heading = useId();
  const left = useLeft(settings);
  const [hidden, setHidden] = useState<boolean>();
  const [used, setUsed] = useState<boolean>();
  // Put away just now: it gives way to a line with "Undo", until the panel shows another page.
  const [justHidden, setJustHidden] = useState(false);
  const [backFromUndo, setBackFromUndo] = useState(false);
  // Putting it away, or back, wasn't kept: it shows, and says so.
  const [unkept, setUnkept] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  const hide = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Unread, it shows: put away is the person's choice, never what a failed read decides.
    void settings
      .get('setupHiddenInPanel')
      .then(setHidden)
      .catch((error: unknown) => {
        logger.error('Setup: couldn’t read whether the panel’s setup was put away', error);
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
  // The keyboard keeps its place: on the line as it goes, so it's read out, and back on the × once
  // Undo brings it back.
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
    setUnkept(false);
    settings.set('setupHiddenInPanel', put).catch((error: unknown) => {
      logger.error('Setup: the panel’s setup couldn’t be put away or back', error);
      setHidden(false);
      setJustHidden(false);
      setBackFromUndo(true);
      setUnkept(true);
    });
  };

  if (left === undefined || hidden === undefined || used === undefined) return null;
  const inSteps = alone && !used;
  if (justHidden) {
    return (
      <div className={styles[inSteps ? 'setup' : 'foot']}>
        <p role="status" ref={line} tabIndex={-1} className={styles['putAway']}>
          Setup hidden here. It’s still on the Jobs page.{' '}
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
  const problem = unkept && (
    <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
  );
  if (!inSteps) {
    return (
      <div className={styles['foot']}>
        <div className={`${styles['titled'] ?? ''} ${styles['line'] ?? ''}`}>
          <PillButton
            variant="link"
            inLine
            onPress={() => {
              open(addressOf(next.id));
            }}
          >
            Finish setting up
          </PillButton>
          <HowFar done={done} />
          {putAway}
        </div>
        {problem}
      </div>
    );
  }
  return (
    <section className={styles['setup']} aria-labelledby={heading}>
      <div className={styles['titled']}>
        <h2 id={heading} className={styles['label']}>
          Finish setting up
        </h2>
        <p className={styles['far']}>
          <HowFar done={done} />
        </p>
        {putAway}
      </div>
      {problem}
      <SetupSteps next={next} done={done} open={open} />
    </section>
  );
}
