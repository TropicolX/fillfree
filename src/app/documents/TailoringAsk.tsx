import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { describeError, type ErrorAction } from '../../ai/error-messages';
import { ProviderError, toProviderError } from '../../ai/errors';
import { OfferChanged, type Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import { Button, ButtonLink } from '../../ui/components/Button';
import { askButton, plantedWords } from '../feed/read-words';
import { hrefOf } from '../router';
import styles from './tailoring-ask.module.css';
import {
  hasLines,
  landedWords,
  noneHeldWords,
  offerWords,
  withoutAiWords,
} from './tailoring-words';
import type { Tailorings } from './tailorings';

/*
 * Their AI's part in a job's resume, over its changes, in a card of its own as the job's closer
 * read is: what asking would do and cost, with the button; a line while it's asked; why it didn't
 * come, with its own way on. Once asked, that none of its lines held up where none did, and any
 * lines in the posting written for an AI. With no AI of theirs, how one would help. The order's
 * rows stay under it all along, and each change takes the keyboard where the press left it.
 */

type Step =
  /** `changed` where it's said again because what asking would be changed at the press. */
  | { step: 'offer'; offer: Offer; changed?: boolean }
  /** `action` is the failure's own way on: another try, settings, or the provider's page. */
  | {
      step: 'failed';
      offer: Offer;
      words: string;
      code?: string | undefined;
      action?: ErrorAction | undefined;
    }
  /** No AI of theirs could do it by the press. */
  | { step: 'gone' }
  /** As the tailoring is: asked, or with no AI of theirs to ask. */
  | { step: 'settled' };

/** A request running: what it was asked as, where that's known, for what its failure says. */
interface Running {
  readonly asked: Promise<KeptTailoring>;
  readonly offer: Offer | undefined;
}

export function TailoringAsk({
  jobId,
  tailoring,
  offer,
  why: none,
  asking,
  ask,
  onAsked,
  changes,
}: {
  jobId: string;
  tailoring: KeptTailoring;
  /** What asking would be, where it hasn't been asked and an AI of theirs can. */
  offer: Offer | undefined;
  /** Why none of their AIs can be asked now, where it hasn't been asked. */
  why: NoRoute | undefined;
  /** Their AI's tailoring, where it was being asked for as the page opened. */
  asking: Promise<KeptTailoring> | undefined;
  ask: Tailorings['ask'];
  /** Takes their AI's tailoring as the page's, with its switches. */
  onAsked: (tailoring: KeptTailoring) => void;
  /** The changes' heading: where the keyboard goes once the lines it waited for are here. */
  changes: RefObject<HTMLHeadingElement | null>;
}) {
  const why = useId();
  const [step, setStep] = useState<Step>(() =>
    offer === undefined ? { step: 'settled' } : { step: 'offer', offer },
  );
  const [running, setRunning] = useState<Running | undefined>(() =>
    asking === undefined ? undefined : { asked: asking, offer },
  );
  /** For a screen reader, what came, as the lines join their groups out of sight of the line. */
  const [landed, setLanded] = useState('');

  useEffect(() => {
    if (running === undefined) return;
    let here = true;
    running.asked.then(
      (kept) => {
        if (!here) return;
        setRunning(undefined);
        setStep({ step: 'settled' });
        setLanded(landedWords(kept.changes) ?? '');
        onAsked(kept);
      },
      (error: unknown) => {
        if (!here) return;
        setRunning(undefined);
        if (error instanceof OfferChanged) {
          setStep(
            error.offer === undefined
              ? { step: 'gone' }
              : { step: 'offer', offer: error.offer, changed: true },
          );
          return;
        }
        // Their AI logs its own failures; anything else is logged with its cause here.
        if (!(error instanceof ProviderError)) {
          logger.error('Documents: a resume couldn’t be tailored', error);
        }
        // Asked before the page opened by an AI that's gone since: there's none to try again on.
        if (running.offer === undefined) {
          setStep({ step: 'settled' });
          return;
        }
        const said = describeError(toProviderError(error), running.offer.ref);
        setStep({
          step: 'failed',
          offer: running.offer,
          words: `${said.title}. ${said.body}`,
          code: said.code,
          action: said.action,
        });
      },
    );
    return () => {
      here = false;
    };
  }, [running, onAsked]);

  // Where the press left the keyboard, the next step takes it: the line, the way on, the changes.
  const pressed = useRef(false);
  const line = useRef<HTMLParagraphElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const away = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!pressed.current) return;
    if (running === undefined) pressed.current = false;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const next =
      running !== undefined
        ? line.current
        : step.step === 'failed'
          ? (again.current ?? away.current)
          : (note.current ?? changes.current);
    next?.focus();
  }, [step, running, changes]);

  const press = (offered: Offer) => {
    pressed.current = true;
    setRunning({ asked: ask(jobId, tailoring.profileId, offered), offer: offered });
  };

  const shown = (() => {
    if (running !== undefined) {
      return (
        // Its own node, so what follows it is new and the keyboard is taken there, not left.
        <p key="asking" ref={line} role="status" tabIndex={-1} className={styles['said']}>
          Your AI is saying your lines in this job’s words. It takes about half a minute.
        </p>
      );
    }
    if (step.step === 'offer') {
      const { offer: offered } = step;
      return (
        <>
          {step.changed === true && (
            <p ref={note} role="status" tabIndex={-1} className={styles['note']}>
              Nothing was sent, as your AI or its price changed since this was shown.
            </p>
          )}
          <p id={why} className={styles['said']}>
            {offerWords(offered)}
          </p>
          <Button
            variant="secondary"
            aria-describedby={why}
            onPress={() => {
              press(offered);
            }}
          >
            {askButton(offered)}
          </Button>
        </>
      );
    }
    if (step.step === 'failed') {
      const { offer: offered, action } = step;
      return (
        <>
          <Failure
            error={{ words: step.words, code: step.code }}
            className={styles['problem']}
            step="documents"
          />
          {action === undefined || action.kind === 'retry' ? (
            <Button
              ref={again}
              variant="secondary"
              onPress={() => {
                press(offered);
              }}
            >
              {askButton(offered, 'Try again')}
            </Button>
          ) : action.kind === 'link' ? (
            <ButtonLink
              ref={away}
              variant="secondary"
              href={action.href}
              target="_blank"
              rel="noreferrer"
            >
              {action.label}
            </ButtonLink>
          ) : (
            // A key, a model or a sign-in is put right in settings, and the offer is here after.
            <ButtonLink ref={away} variant="secondary" href={hrefOf('settings')}>
              Open settings
            </ButtonLink>
          )}
        </>
      );
    }
    if (step.step === 'gone') {
      return (
        <p ref={note} role="status" tabIndex={-1} className={styles['said']}>
          None of your AIs can do it now, so nothing was sent.
        </p>
      );
    }
    if (!tailoring.asked) {
      return (
        <>
          <p className={styles['said']}>{withoutAiWords(none)}</p>
          <ButtonLink variant="link" href={hrefOf('settings')}>
            {none === undefined || none === 'none-connected'
              ? 'Connect an AI'
              : 'Connect another AI'}
          </ButtonLink>
        </>
      );
    }
    const { planted } = tailoring;
    if (hasLines(tailoring.changes) && planted.length === 0) return null;
    return (
      <>
        {!hasLines(tailoring.changes) && (
          <p ref={note} tabIndex={-1} className={styles['said']}>
            {noneHeldWords(tailoring.changes)}
          </p>
        )}
        {planted.length > 0 && (
          <div className={styles['planted']}>
            <p className={styles['note']}>{plantedWords(planted.length)}</p>
            {planted.map(({ sentence }) => (
              <p key={sentence} className={styles['note']}>
                “{sentence}”
              </p>
            ))}
          </div>
        )}
      </>
    );
  })();

  return (
    <>
      {shown !== null && <div className={styles['ask']}>{shown}</div>}
      <VisuallyHidden>
        <p role="status">{landed}</p>
      </VisuallyHidden>
    </>
  );
}
