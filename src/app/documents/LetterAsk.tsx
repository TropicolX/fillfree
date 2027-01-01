import { type Ref, useEffect, useId, useRef } from 'react';
import type { ErrorAction } from '../../ai/error-messages';
import type { Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import { Failure } from '../../errors/Failure';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { askButton } from '../feed/read-words';
import { hrefOf } from '../router';
import styles from './letter-editor.module.css';
import {
  CHANGED_SINCE,
  connectWords,
  NONE_CAN,
  NOTHING_SENT,
  NOTHING_TO_WRITE_FROM,
  withoutAiWords,
  writeWords,
} from './letter-words';
import ask from './tailoring-ask.module.css';

/*
 * Their AI's part in a job's letter. Before it's written, or once the posting or the profile has
 * changed since, a card over the letter, as the resume's is: what writing it does and costs, with
 * the button, or why it can't, with the way to put that right. Once it's written, under it: write
 * it again at its price, and Undo after. A failure, or a press that sent nothing, is said where the
 * press was, with its way on.
 */

/** Where their AI's last press left the letter. */
export type Step =
  | { step: 'settled' }
  /** What writing it would be changed by the press, so nothing was sent: it's offered again. */
  | { step: 'offer changed'; offer: Offer }
  /** `action` is the failure's own way on: another try, settings, or the provider's page. */
  | {
      step: 'failed';
      offer: Offer;
      words: string;
      code?: string | undefined;
      action?: ErrorAction | undefined;
    }
  /** No AI of theirs could do it by the press, so nothing was sent. */
  | { step: 'none can'; why: NoRoute }
  /** Nothing was left to write from by the press: no story, no line of a job that fits. */
  | { step: 'nothing' };

export interface Asking {
  /** Whether their AI wrote the letter shown. */
  written: boolean;
  /** Whether the posting or the profile has changed since it was written. */
  changed: boolean;
  /** What writing it would be now, where an AI of theirs can. */
  offer: Offer | undefined;
  /** Why none of their AIs can write it now. */
  why: NoRoute | undefined;
  /** Where the profile says nothing a letter could be written from. */
  nothing: boolean;
  step: Step;
  /** Whether the letter before the last one written can be put back. */
  undo: boolean;
  /** Whether a paragraph is being written again, so the whole letter waits till it's here. */
  waiting: boolean;
  onWrite: (offer: Offer) => void;
  onUndo: () => void;
}

/**
 * Whether what there is to say goes under the letter: once it's written, and still holds; and
 * where their AI can't write it, as a letter they write themself doesn't start with why.
 */
export const isUnder = ({
  written,
  changed,
  offer,
  step,
}: Pick<Asking, 'written' | 'changed' | 'offer' | 'step'>): boolean =>
  written ? !changed : offer === undefined && step.step === 'settled';

/** Whether there's nothing to say as the letter is: nothing to press and nothing to put right. */
const quiet = ({ written, changed, offer, why, nothing, undo }: Asking): boolean =>
  written ? !changed && offer === undefined && !undo : !nothing && offer === undefined && !why;

export function LetterAsk(asking: Asking) {
  const said = useId();
  const { step, written, onWrite } = asking;
  // Where a press left the keyboard with nothing, as its button went, the step's own way on.
  const again = useRef<HTMLButtonElement>(null);
  const away = useRef<HTMLAnchorElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (step.step === 'settled') return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    (again.current ?? away.current ?? note.current)?.focus();
  }, [step]);

  if (step.step === 'settled' && quiet(asking)) return null;
  let shown;
  if (step.step === 'failed') {
    const { action } = step;
    shown = (
      <>
        <Failure
          error={{ words: step.words, code: step.code }}
          className={ask['problem']}
          step="documents"
        />
        <WayOn
          action={action}
          offer={step.offer}
          variant="secondary"
          onWrite={onWrite}
          again={again}
          away={away}
        />
      </>
    );
  } else if (step.step === 'none can') {
    shown = (
      <>
        <p ref={note} role="status" tabIndex={-1} className={ask['said']}>
          {NONE_CAN}
        </p>
        <ButtonLink variant="link" href={hrefOf('settings')}>
          {connectWords(step.why)}
        </ButtonLink>
      </>
    );
  } else if (step.step === 'nothing') {
    shown = (
      <>
        <p ref={note} role="status" tabIndex={-1} className={ask['said']}>
          {NOTHING_TO_WRITE_FROM}
        </p>
        <AddStory />
      </>
    );
  } else if (step.step === 'offer changed') {
    shown = (
      <>
        <p ref={note} role="status" tabIndex={-1} className={ask['note']}>
          {NOTHING_SENT}
        </p>
        {!written && (
          <p id={said} className={ask['said']}>
            {writeWords(step.offer)}
          </p>
        )}
        <WriteButton
          offer={step.offer}
          word={written ? 'Write it again' : 'Write my cover letter'}
          describedBy={written ? undefined : said}
          onWrite={onWrite}
        />
      </>
    );
  } else {
    shown = <Settled {...asking} said={said} />;
  }
  const under = written ? styles['again'] : styles['another'];
  return <div className={isUnder(asking) ? under : ask['ask']}>{shown}</div>;
}

/** A failure's way on: another try at its price, the provider's own page, or settings. */
export function WayOn({
  action,
  offer,
  variant,
  onWrite,
  again,
  away,
}: {
  action: ErrorAction | undefined;
  offer: Offer;
  variant: 'secondary' | 'link';
  onWrite: (offer: Offer) => void;
  again: Ref<HTMLButtonElement>;
  away: Ref<HTMLAnchorElement>;
}) {
  if (action === undefined || action.kind === 'retry') {
    return (
      <WriteButton ref={again} offer={offer} word="Try again" variant={variant} onWrite={onWrite} />
    );
  }
  if (action.kind === 'link') {
    return (
      <ButtonLink ref={away} variant={variant} href={action.href} target="_blank" rel="noreferrer">
        {action.label}
      </ButtonLink>
    );
  }
  // A key, a model or a sign-in is put right in settings, and the offer is here after.
  return (
    <ButtonLink ref={away} variant={variant} href={hrefOf('settings')}>
      Open settings
    </ButtonLink>
  );
}

/** A button that asks their AI to write the letter, or a part of it, with what it costs. */
export function WriteButton({
  offer,
  word,
  describedBy,
  variant = 'secondary',
  onWrite,
  ref,
}: {
  offer: Offer;
  word: string;
  describedBy?: string | undefined;
  variant?: 'secondary' | 'link';
  onWrite: (offer: Offer) => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <NeedsInternet ai>
      <Button
        ref={ref}
        variant={variant}
        aria-describedby={describedBy}
        onPress={() => {
          onWrite(offer);
        }}
      >
        {askButton(offer, word)}
      </Button>
    </NeedsInternet>
  );
}

/** The way to give their AI something to write a letter from. */
export function AddStory() {
  return (
    <ButtonLink variant="link" href={hrefOf('stories')}>
      Add a story
    </ButtonLink>
  );
}

/** What's said as the letter is, with no press to answer. */
function Settled({
  written,
  changed,
  offer,
  why,
  nothing,
  undo,
  waiting,
  onWrite,
  onUndo,
  said,
}: Asking & { said: string }) {
  const connect = (none: NoRoute) => (
    <>
      <p className={ask['said']}>{withoutAiWords(none)}</p>
      <ButtonLink variant="link" href={hrefOf('settings')}>
        {connectWords(none)}
      </ButtonLink>
    </>
  );
  if (!written) {
    if (nothing) {
      return (
        <>
          <p className={ask['said']}>{NOTHING_TO_WRITE_FROM}</p>
          <AddStory />
        </>
      );
    }
    if (offer !== undefined) {
      return (
        <>
          <p id={said} className={ask['said']}>
            {writeWords(offer)}
          </p>
          <WriteButton
            offer={offer}
            word="Write my cover letter"
            describedBy={said}
            onWrite={onWrite}
          />
        </>
      );
    }
    return why === undefined ? null : connect(why);
  }
  // Changed since, it says what writing it again would be, or why it can't be.
  const instead = !changed ? null : nothing ? (
    <>
      <p className={ask['said']}>{NOTHING_TO_WRITE_FROM}</p>
      <AddStory />
    </>
  ) : (
    why !== undefined && connect(why)
  );
  return (
    <>
      {changed && <p className={ask['said']}>{CHANGED_SINCE}</p>}
      {offer === undefined
        ? instead
        : !waiting && <WriteButton offer={offer} word="Write it again" onWrite={onWrite} />}
      {undo && (
        <Button variant="link" onPress={onUndo}>
          Undo
        </Button>
      )}
    </>
  );
}
