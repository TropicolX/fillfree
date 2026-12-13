import { type ReactNode, type Ref, useContext, useEffect, useId, useRef, useState } from 'react';
import { describeError, type ErrorAction } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { OfferChanged, type Offer } from '../../ai/offer';
import { ERRORS } from '../../errors/errors';
import { Failure, type Shown, ShownAt } from '../../errors/Failure';
import { standing } from '../../letters/held';
import { logger } from '../../lib/logger';
import { gmailCompose } from '../../outreach/gmail';
import { MOST_SUBJECT } from '../../outreach/note';
import type { Flag } from '../../tailoring/traced';
import type { Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Skeleton } from '../../ui/components/Skeleton';
import { showToast } from '../../ui/components/Toast';
import { FlagList } from '../documents/FlagList';
import { AddStory, WayOn } from '../documents/LetterAsk';
import { connectWords, NONE_CAN, NOTHING_SENT } from '../documents/letter-words';
import { askButton } from '../feed/read-words';
import { hrefOf } from '../router';
import {
  COPY_MESSAGE,
  MESSAGE_COPIED,
  noteHeading,
  noteWithoutAi,
  noteWords,
  NOTHING_FOR_A_NOTE,
  SENT_FROM_GMAIL,
  WRITING_NOTE,
} from './note-words';
import type { NoteHere, WritingToThem } from './writing-to-them';
import styles from './application.module.css';

/*
 * Writing to someone on an application (DESIGN 7, "Writing to them"), a part under their row: its
 * heading, taking focus; what their AI would write and who pays, with "Write it" and "Cancel"; or
 * why it can't, with the way to put that right. Written, the subject and the message, theirs to
 * change, with what in them isn't true, "Open in Gmail" and "Copy message": nothing is sent from
 * here. Closed, by Cancel while it's written too, the part stops its request, and the note is gone.
 */

/** Where the part is. */
type Step =
  | { is: 'reading' }
  /** What writing it would be couldn't be read. */
  | { is: 'unready' }
  /** What writing it would be; `pressed` where a press sent nothing, as it had changed. */
  | { is: 'asking'; here: NoteHere; pressed?: true }
  | { is: 'writing'; offer: Offer }
  | {
      is: 'failed';
      offer: Offer;
      words: string;
      code?: string | undefined;
      action?: ErrorAction | undefined;
    }
  | { is: 'written'; subject: string; message: string; flags: Flag[] };

export function WriteToThem({
  id,
  contact,
  writing,
  onClose,
}: {
  /** The application they're on. */
  id: string;
  contact: Contact & { email: string };
  writing: WritingToThem;
  /** Closes the part: Cancel, Close, or the contact gone. */
  onClose: () => void;
}) {
  const shown = useContext(ShownAt);
  const named = useId();
  const said = useId();
  const [step, setStep] = useState<Step>({ is: 'reading' });
  const heading = useRef<HTMLHeadingElement>(null);
  const part = useRef<HTMLElement>(null);
  // A failure's way on: another try, or the provider's page or settings.
  const again = useRef<HTMLButtonElement>(null);
  const away = useRef<HTMLAnchorElement>(null);
  /** The request running, stopped by Cancel or as the part goes. */
  const running = useRef<AbortController | undefined>(undefined);
  const live = useRef(true);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  /** What writing it would be, read again; `pressed` after a press that sent nothing. */
  const read = (pressed?: true) => {
    writing.open(id, contact.id).then(
      (here) => {
        if (!live.current) return;
        if (here === undefined) close.current();
        else setStep({ is: 'asking', here, ...(pressed && { pressed }) });
      },
      (error: unknown) => {
        logger.error('Applications: what writing a note would be couldn’t be read', error);
        if (live.current) setStep({ is: 'unready' });
      },
    );
  };

  useEffect(() => {
    live.current = true;
    heading.current?.focus();
    read();
    return () => {
      live.current = false;
      running.current?.abort();
    };
    // Read once as the part opens; Try again reads it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Where a press left the keyboard with nothing, as its button went, what it came to has it; the
  // message, as it's written. Each once as the part comes to it, never as they type.
  const at = step.is === 'asking' && step.pressed === true ? 'pressed' : step.is;
  useEffect(() => {
    if (at === 'written') {
      part.current?.querySelector('textarea')?.focus();
      return;
    }
    if (at === 'reading' || at === 'asking') return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    (
      again.current ??
      away.current ??
      part.current?.querySelector<HTMLElement>('[data-lands]')
    )?.focus();
  }, [at]);

  const write = (offer: Offer) => {
    const stop = new AbortController();
    running.current = stop;
    setStep({ is: 'writing', offer });
    writing.write(id, contact.id, offer, stop.signal).then(
      ({ subject, message, flags }) => {
        if (!stop.signal.aborted) setStep({ is: 'written', subject, message, flags });
      },
      (error: unknown) => {
        if (stop.signal.aborted) return;
        if (error instanceof OfferChanged) {
          if (error.offer === undefined) read(true);
          else setStep({ is: 'asking', here: { offer: error.offer }, pressed: true });
          return;
        }
        logger.error('Applications: a note couldn’t be written', error);
        const human = describeError(toProviderError(error), offer.ref);
        setStep({
          is: 'failed',
          offer,
          words: `${human.title}. ${human.body}`,
          code: human.code,
          action: human.action,
        });
      },
    );
  };

  // Closed, the part stops any request it's running as it goes.
  const cancel = (
    <Button variant="link" onPress={onClose}>
      Cancel
    </Button>
  );

  return (
    <section ref={part} className={styles['note']} aria-labelledby={named}>
      <h4 id={named} ref={heading} tabIndex={-1} className={styles['noteTitle']}>
        {noteHeading(contact.name)}
      </h4>
      {step.is === 'written' ? (
        <Written
          step={step}
          to={contact.email}
          shown={shown}
          onChange={setStep}
          onClose={onClose}
        />
      ) : (
        <Asking
          step={step}
          said={said}
          shown={shown}
          cancel={cancel}
          ways={{ again, away }}
          onWrite={write}
          read={read}
        />
      )}
    </section>
  );
}

/** The part before the note is written: what writing it would be, or what a press came to. */
function Asking({
  step,
  said,
  shown,
  cancel,
  ways: wayOn,
  onWrite,
  read,
}: {
  step: Exclude<Step, { is: 'written' }>;
  said: string;
  shown: Shown;
  cancel: ReactNode;
  /** Where a failure's way on is, for the keyboard to land on. */
  ways: { again: Ref<HTMLButtonElement>; away: Ref<HTMLAnchorElement> };
  onWrite: (offer: Offer) => void;
  read: () => void;
}) {
  const ways = (...first: ReactNode[]) => (
    <div className={styles['noteWays']}>
      {first}
      {cancel}
    </div>
  );
  switch (step.is) {
    case 'reading':
      return (
        <>
          <div aria-hidden="true">
            <Skeleton type="body" width="long" />
          </div>
          {ways()}
        </>
      );
    case 'unready':
      return (
        <>
          <Failure error={ERRORS.noteUnready} className={styles['problem']} {...shown} />
          {ways(
            <Button
              key="again"
              variant="secondary"
              data-lands
              onPress={() => {
                read();
              }}
            >
              Try again
            </Button>,
          )}
        </>
      );
    case 'writing':
      return (
        <>
          <p className={styles['noteSaid']}>{noteWords(step.offer)}</p>
          {ways(
            <p
              key="writing"
              role="status"
              tabIndex={-1}
              data-lands
              className={styles['noteWriting']}
            >
              {WRITING_NOTE}
            </p>,
          )}
        </>
      );
    case 'failed':
      return (
        <>
          <Failure
            error={{ words: step.words, code: step.code }}
            className={styles['problem']}
            {...shown}
          />
          {ways(
            <WayOn
              key="way"
              action={step.action}
              offer={step.offer}
              variant="secondary"
              onWrite={onWrite}
              again={wayOn.again}
              away={wayOn.away}
            />,
          )}
        </>
      );
    case 'asking': {
      const { here, pressed } = step;
      // What a press that sent nothing came to is said as it comes, and has the keyboard.
      const note = (words: string) =>
        pressed ? (
          <p role="status" tabIndex={-1} data-lands className={styles['noteSaid']}>
            {words}
          </p>
        ) : (
          <p className={styles['noteSaid']}>{words}</p>
        );
      if (here.offer !== undefined) {
        const { offer } = here;
        return (
          <>
            {pressed && note(NOTHING_SENT)}
            <p id={said} className={styles['noteSaid']}>
              {noteWords(offer)}
            </p>
            {ways(
              <Button
                key="write"
                variant="primary"
                aria-describedby={said}
                onPress={() => {
                  onWrite(offer);
                }}
              >
                {askButton(offer, 'Write it')}
              </Button>,
            )}
          </>
        );
      }
      if (here.why !== undefined) {
        return (
          <>
            {note(pressed ? NONE_CAN : noteWithoutAi(here.why))}
            {ways(
              <ButtonLink key="connect" variant="link" href={hrefOf('settings')}>
                {connectWords(here.why)}
              </ButtonLink>,
            )}
          </>
        );
      }
      return (
        <>
          {note(NOTHING_FOR_A_NOTE)}
          {ways(<AddStory key="story" />)}
        </>
      );
    }
  }
}

/** The note, written: the subject and the message, theirs to change, the way to Gmail, a copy. */
function Written({
  step,
  to,
  shown,
  onChange,
  onClose,
}: {
  step: Extract<Step, { is: 'written' }>;
  to: string;
  shown: Shown;
  onChange: (step: Step) => void;
  onClose: () => void;
}) {
  const { subject, message, flags } = step;
  /** Whether the browser wouldn't copy it, said until a press copies it. */
  const [refused, setRefused] = useState(false);
  const copy = () => {
    setRefused(false);
    navigator.clipboard.writeText(message).then(
      () => {
        showToast({ text: MESSAGE_COPIED });
      },
      (error: unknown) => {
        logger.warn('Applications: the browser wouldn’t copy a note', error);
        setRefused(true);
      },
    );
  };
  return (
    <>
      <Field
        label="Subject"
        value={subject}
        maxLength={MOST_SUBJECT}
        autoComplete="off"
        onChange={(value) => {
          onChange({ ...step, subject: value });
        }}
      />
      <Field
        label="Message"
        multiline
        value={message}
        autoComplete="off"
        onChange={(value) => {
          onChange({ ...step, message: value });
        }}
      />
      <FlagList flags={standing(flags, `${subject}\n${message}`)} />
      {refused && <Failure error={ERRORS.noteNotCopied} className={styles['problem']} {...shown} />}
      <div className={styles['noteWays']}>
        <ButtonLink
          variant="primary"
          href={gmailCompose(to, subject, message)}
          target="_blank"
          rel="noreferrer"
        >
          Open in Gmail
        </ButtonLink>
        <Button variant="link" onPress={copy}>
          {COPY_MESSAGE}
        </Button>
        <Button variant="link" onPress={onClose}>
          Close
        </Button>
      </div>
      <p className={styles['noteSmall']}>{SENT_FROM_GMAIL}</p>
    </>
  );
}
