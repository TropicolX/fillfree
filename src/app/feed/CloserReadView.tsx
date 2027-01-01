import { useEffect, useId, useRef, useState } from 'react';
import { describeError, type ErrorAction } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { logger } from '../../lib/logger';
import { nothingHeld, type CloserRead } from '../../jobs/fit/closer-read';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { hrefOf } from '../router';
import { OfferChanged, type Offer } from '../../ai/offer';
import type { CloserReads } from './closer-reads';
import styles from './fit.module.css';
import { askButton, askWords } from './read-words';

/*
 * An AI's closer read of a job, under its fit, in a card of its own as their AI's words and not
 * fillfree's: what asking does and costs, with the button; a line while it reads; then the read,
 * what of it held up against the posting and the profile; or why it didn't come. Nothing where no
 * AI of theirs can do it. Where what asking would be changed before it was sent, nothing was, and
 * the new offer is said. Each change takes the keyboard where the press left it.
 */

type Step =
  /** `changed` where it's said again because what asking would be changed at the press. */
  | { step: 'ask'; offer: Offer; changed?: boolean }
  | { step: 'reading'; offer: Offer }
  | { step: 'read'; read: CloserRead; offer?: Offer }
  /** `action` is the failure's own way on: another try, settings, or the provider's page. */
  | {
      step: 'failed';
      offer: Offer;
      words: string;
      code?: string | undefined;
      action?: ErrorAction | undefined;
    }
  /** No AI of theirs could read it by the press. */
  | { step: 'gone' }
  /** Whether one can, or has, couldn't be read. */
  | { step: 'unread' };

export function CloserReadView({
  jobId,
  reads,
  named,
}: {
  jobId: string;
  reads: CloserReads;
  /** The profile's name, where more than one is kept. */
  named?: string | undefined;
}) {
  const heading = useId();
  const why = useId();
  const [here, setHere] = useState<{ jobId: string } & Step>();
  const [looks, setLooks] = useState(0);
  useEffect(() => {
    let live = true;
    reads.of(jobId).then(
      (found) => {
        if (!live || found === undefined) return;
        setHere(
          'kept' in found
            ? { jobId, step: 'read', read: found.kept }
            : { jobId, step: 'ask', offer: found.offer },
        );
      },
      (error: unknown) => {
        logger.warn('Jobs: an AI’s read of a job couldn’t be looked for', error);
        if (live) setHere({ jobId, step: 'unread' });
      },
    );
    return () => {
      live = false;
    };
  }, [reads, jobId, looks]);

  // Where the press left the keyboard, the next step takes it: the line, the read, or the way on.
  const pressed = useRef(false);
  const line = useRef<HTMLParagraphElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const away = useRef<HTMLAnchorElement>(null);
  const step = here?.jobId === jobId ? here : undefined;
  useEffect(() => {
    if (!pressed.current || step === undefined || step.step === 'unread') return;
    if (step.step !== 'reading') pressed.current = false;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const next =
      step.step === 'failed'
        ? (again.current ?? away.current)
        : { ask: note, gone: note, reading: line, read: title }[step.step].current;
    (next ?? title.current)?.focus();
  }, [step]);

  if (step === undefined) return null;
  if (step.step === 'unread') {
    return (
      <Trouble
        error={ERRORS.closerReadUnread}
        step="jobs"
        onAgain={() => {
          // The button goes once it's read, so the keyboard goes to what comes in its place.
          pressed.current = true;
          setLooks((count) => count + 1);
        }}
      />
    );
  }

  const ask = (offer: Offer) => {
    pressed.current = true;
    setHere({ jobId, step: 'reading', offer });
    const shown = (next: Step) => {
      setHere((now) => (now?.jobId === jobId ? { jobId, ...next } : now));
    };
    reads.ask(jobId, offer).then(
      (read) => {
        shown({ step: 'read', read, offer });
      },
      (error: unknown) => {
        if (error instanceof OfferChanged) {
          shown(
            error.offer === undefined
              ? { step: 'gone' }
              : { step: 'ask', offer: error.offer, changed: true },
          );
          return;
        }
        const {
          title: said,
          body,
          code,
          action,
        } = describeError(toProviderError(error), offer.ref);
        shown({ step: 'failed', offer, words: `${said}. ${body}`, code, action });
      },
    );
  };

  // Each read is keyed so it's drawn new, not in the nodes shown while it read: Firefox leaves
  // focus on a reused paragraph, and its heading would never take it.
  if (step.step === 'read' && !nothingHeld(step.read)) {
    const { sentences, fits, needs } = step.read;
    return (
      <section key="read" className={styles['closer']} aria-labelledby={heading}>
        <h3 id={heading} ref={title} tabIndex={-1} className={styles['heading']}>
          Your AI’s read
        </h3>
        {sentences.length > 0 && <p className={styles['said']}>{sentences.join(' ')}</p>}
        {fits.length > 0 && (
          <div className={styles['group']}>
            <h4 className={styles['heading']}>Where it says you fit</h4>
            <ul className={styles['readFits']}>
              {fits.map(({ words, passage }) => (
                <li key={words} className={styles['readFit']}>
                  {words}
                  <span className={styles['passage']}>“{passage}”</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {needs.length > 0 && (
          <div className={styles['group']}>
            <h4 className={styles['heading']}>What it says you’d need</h4>
            <ul className={styles['gaps']}>
              {needs.map((need) => (
                <li key={need}>{need}</li>
              ))}
            </ul>
          </div>
        )}
        <p className={styles['whence']}>
          Your AI’s words, checked against the posting and your profile. The score stays fillfree’s,
          worked out the same way for every job.
        </p>
      </section>
    );
  }

  // Nothing of a read held up: said, with the way to ask again where it was asked here.
  if (step.step === 'read') {
    const { offer } = step;
    return (
      <section key="unheld" className={styles['closer']} aria-labelledby={heading}>
        <h3 id={heading} ref={title} tabIndex={-1} className={styles['heading']}>
          A closer read
        </h3>
        <p className={styles['said']}>
          None of what your AI said could be checked against the posting and your profile, so it
          isn’t shown.
        </p>
        {offer !== undefined && (
          <div>
            <NeedsInternet ai alone>
              <Button
                variant="secondary"
                onPress={() => {
                  ask(offer);
                }}
              >
                {askButton(offer, 'Ask again')}
              </Button>
            </NeedsInternet>
          </div>
        )}
      </section>
    );
  }

  if (step.step === 'gone') {
    return (
      <section className={styles['closer']} aria-labelledby={heading}>
        <h3 id={heading} ref={title} tabIndex={-1} className={styles['heading']}>
          A closer read
        </h3>
        <p ref={note} role="status" tabIndex={-1} className={styles['said']}>
          None of your AIs can read it now, so nothing was sent.
        </p>
      </section>
    );
  }

  const { offer } = step;
  return (
    <section className={styles['closer']} aria-labelledby={heading}>
      <h3 id={heading} ref={title} tabIndex={-1} className={styles['heading']}>
        A closer read
      </h3>
      {step.step === 'ask' && step.changed === true && (
        <p ref={note} role="status" tabIndex={-1} className={styles['whence']}>
          Nothing was sent: who reads it or what it costs changed since this was shown.
        </p>
      )}
      <p id={why} className={styles['said']}>
        {askWords(offer, named)}
      </p>
      {step.step === 'ask' && (
        <div>
          <NeedsInternet ai alone>
            <Button
              variant="secondary"
              aria-describedby={why}
              onPress={() => {
                ask(offer);
              }}
            >
              {askButton(offer)}
            </Button>
          </NeedsInternet>
        </div>
      )}
      {step.step === 'reading' && (
        <p ref={line} role="status" tabIndex={-1} className={styles['whence']}>
          Your AI is reading the posting and your profile.
        </p>
      )}
      {step.step === 'failed' && (
        <>
          <Failure
            error={{ words: step.words, code: step.code }}
            className={styles['problem']}
            step="jobs"
          />
          <div>
            {step.action === undefined || step.action.kind === 'retry' ? (
              <NeedsInternet ai alone>
                <Button
                  ref={again}
                  variant="secondary"
                  onPress={() => {
                    ask(offer);
                  }}
                >
                  {askButton(offer, 'Try again')}
                </Button>
              </NeedsInternet>
            ) : step.action.kind === 'link' ? (
              <ButtonLink
                ref={away}
                variant="secondary"
                href={step.action.href}
                target="_blank"
                rel="noreferrer"
              >
                {step.action.label}
              </ButtonLink>
            ) : (
              // A key, a model or a sign-in is put right in settings, and the read is there after.
              <ButtonLink ref={away} variant="secondary" href={hrefOf('settings')}>
                Open settings
              </ButtonLink>
            )}
          </div>
        </>
      )}
    </section>
  );
}
