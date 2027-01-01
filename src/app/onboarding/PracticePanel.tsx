import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Section } from '../../engine/sections';
import { ERRORS } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
import { PanelLogo } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { ActivityLog, type LogEntry } from '../../ui/components/ActivityLog';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Paper } from '../../ui/components/Paper';
import { Steps, type Step } from '../../ui/components/Progress';
import { overJob } from '../panel/job-named';
import { fillingWords, finishOf, markedOf, statusOf, type RunState } from '../panel/run-words';
import { RunSaid } from '../panel/RunSaid';
import { PRACTICE_EMPLOYER } from './practice';
import styles from './practice-panel.module.css';

/** Where the practice run is, as its panel says: the states a run beside any form has. */
export type PracticeRun = Exclude<RunState, { state: 'nothing' }>;

/**
 * fillfree's side panel beside the practice application (SPEC 4.1, step 7), drawn as it shows on
 * an employer's page: the job it's working on, where the run is, and its one button, with "Stop"
 * in reach while it fills (DESIGN 6). Its title isn't a heading: the form's is, and the page
 * shouldn't name the job twice in its outline. A button that replaces the one pressed takes focus,
 * so the keyboard never loses its place.
 */
export function PracticePanel({
  job,
  run,
  sections,
  entries,
  card,
  onFill,
  onStop,
  onUndo,
  onAddResume,
}: {
  job: string;
  run: PracticeRun;
  /** The form's sections as its steps, each done, current or still to come, with its shares. */
  sections: readonly (Step & { label: Section })[];
  /** What it did on this visit, as its log tells it. */
  entries: readonly LogEntry[];
  /** A question left for the person, such as the why card, under the steps. */
  card?: ReactNode;
  /** Fill what code can: the whole form, or the rest of it after a stop. */
  onFill: () => void;
  onStop: () => void;
  /** Takes out what fillfree put in, where it's still as fillfree left it, and starts the run again. */
  onUndo: () => void;
  onAddResume: () => void;
}) {
  // Whether a card has been here, so steps that come back as it goes fade in, not jump in.
  const [hadCard, setHadCard] = useState(card !== undefined);
  if (card !== undefined && !hadCard) setHadCard(true);
  const back = card === undefined && hadCard;
  const stop = useRef<HTMLButtonElement>(null);
  const rest = useRef<HTMLButtonElement>(null);
  const fill = useRef<HTMLButtonElement>(null);
  // "Stop" comes as "Fill it" goes, "Fill the rest" as "Stop" goes, and "Fill it" back as "Undo
  // the fill" goes: each takes focus. Only an undo brings "Fill it" back, so the first one, there
  // as the step opens, leaves focus on the title.
  const was = useRef(run.state);
  useEffect(() => {
    if (run.state === 'filling') stop.current?.focus();
    if (run.state === 'stopped') rest.current?.focus();
    if (run.state === 'ready' && was.current !== 'ready') fill.current?.focus();
    was.current = run.state;
  }, [run.state]);
  return (
    <section className={styles['panel']} aria-label="fillfree’s side panel">
      <header className={styles['header']}>
        <PanelLogo />
        {run.state === 'filling' && (
          <span className={styles['going']}>
            {/* The line under it says once, to screen readers, that it's filling. */}
            {run.at !== undefined && run.total !== undefined && (
              <span aria-hidden="true">{fillingWords({ at: run.at, total: run.total })}</span>
            )}
            <Button variant="stop" compact onPress={onStop} ref={stop}>
              Stop
            </Button>
          </span>
        )}
        {/* Where "Stop" was, once there's nothing to stop: the fill, taken back (SPEC 5's trust). */}
        {(run.state === 'filled' || run.state === 'stopped') && (
          <Button variant="secondary" compact onPress={onUndo}>
            Undo the fill
          </Button>
        )}
      </header>
      <div className={styles['scroll']}>
        <div className={styles['heading']}>
          <span className={styles['eyebrow']}>{overJob('On this page', PRACTICE_EMPLOYER)}</span>
          <p className={styles['title']}>{job}</p>
        </div>
        <div className={styles['body']}>
          {/* At its finish, as the real panel's (DESIGN 7, "The finish"). */}
          {run.state === 'unread' ? (
            <Trouble error={ERRORS.profileUnread} step="onboarding" />
          ) : (
            <RunSaid
              said={finishOf(run) ?? statusOf(run)}
              marked={markedOf(run)}
              className={`${styles['status'] ?? ''} ${run.state === 'filling' ? (styles['unseen'] ?? '') : ''}`}
            />
          )}
          <div className={styles['progress']}>
            {/* Each section's marker is its progress, as on the real panel (DESIGN 7, "The
                form's steps carry its progress"). While a card waits on the person, the steps
                make way for it: the line above says where the run is, and the card needs the
                room. They leave the flow at once, so nothing moves, but stay to be seen while the
                check that ended the run pops, and fade before the card rises in. */}
            <div
              className={styles['steps']}
              data-leaving={card === undefined ? undefined : ''}
              data-back={back ? '' : undefined}
              aria-hidden={card === undefined ? undefined : true}
            >
              <Steps steps={sections} pop label="The form’s sections" />
            </div>
          </div>
          {/* A question left for the person rises in last (SPEC 4.1: "the one for you card arrives
              last"), after the run's last check. */}
          {card !== undefined && (
            <Paper className={styles['cardRoom']} stagger={5}>
              {card}
            </Paper>
          )}
          {/* With a card, the log folds to what fillfree did last, and rises in under it. It stays
              the same log, so when the card goes nothing in it rises in again. */}
          {entries.length > 0 && (
            <div
              className={`${styles['log'] ?? ''} ${card === undefined ? '' : (moment['up'] ?? '')}`}
              {...(card === undefined ? {} : at(5))}
            >
              <ActivityLog entries={entries} rise folded={card !== undefined} />
            </div>
          )}
          {run.state === 'ready' && (
            <Button variant="primary" onPress={onFill} ref={fill}>
              Fill it
            </Button>
          )}
          {run.state === 'stopped' && (
            <Button variant="primary" onPress={onFill} ref={rest}>
              Fill the rest
            </Button>
          )}
          {run.state === 'empty' && (
            <Button variant="primary" onPress={onAddResume}>
              Add your resume
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
