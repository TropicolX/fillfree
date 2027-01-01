import { type ReactNode, useContext, useEffect, useId, useRef, useState } from 'react';
import { describeError, type ErrorAction } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { OfferChanged, type Offer } from '../../ai/offer';
import { ERRORS } from '../../errors/errors';
import { Failure, type Shown, ShownAt } from '../../errors/Failure';
import { standing } from '../../letters/held';
import { logger } from '../../lib/logger';
import { gmailCompose } from '../../outreach/gmail';
import { MOST_SUBJECT, type Note } from '../../outreach/note';
import type { Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Field } from '../../ui/components/Field';
import { Skeleton } from '../../ui/components/Skeleton';
import { showToast } from '../../ui/components/Toast';
import { WaitWords } from '../../ui/components/Waiting';
import { FlagList } from '../documents/FlagList';
import { AddStory, WayOn } from '../documents/LetterAsk';
import { connectWords, NONE_CAN, NOTHING_SENT } from '../documents/letter-words';
import { askButton } from '../feed/read-words';
import { hrefOf } from '../router';
import { WrittenForAnAI } from '../WrittenForAnAI';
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
 * here. "Write it again" keeps the note until the new one comes, with Undo beside it until they
 * type. Closed, by Cancel or Close while it's written too, the part stops its request, and the note
 * is gone.
 */

/** Where asking their AI is: for the note, or under it, for another. */
type Ask =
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
    };

/** The part: where asking is, and the note once it's written. */
interface Part {
  ask: Ask;
  note?: Note | undefined;
  /** What Undo puts back: the note the one shown took the place of, until they type in it. */
  undo?: Note | undefined;
  /** Counted up each time a note takes the one shown's place, so the message takes focus. */
  drawn: number;
}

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
  const [{ ask, note, undo, drawn }, setPart] = useState<Part>({
    ask: { is: 'reading' },
    drawn: 0,
  });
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

  const asking = (next: Ask) => {
    setPart((was) => ({ ...was, ask: next }));
  };

  /** What writing it would be, read again; `pressed` after a press that sent nothing. */
  const read = (pressed?: true) => {
    writing.open(id, contact.id).then(
      (here) => {
        if (!live.current) return;
        if (here === undefined) close.current();
        else asking({ is: 'asking', here, ...(pressed && { pressed }) });
      },
      (error: unknown) => {
        logger.error('Applications: what writing a note would be couldn’t be read', error);
        if (live.current) asking({ is: 'unready' });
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

  // The message, each time a note takes the one shown's place: written, again, or put back.
  useEffect(() => {
    if (drawn > 0) part.current?.querySelector('textarea')?.focus();
  }, [drawn]);

  // Where a press left the keyboard with nothing, as its button went, what it came to has it. Once
  // as the part comes to it, never as they type.
  const at = ask.is === 'asking' && ask.pressed === true ? 'pressed' : ask.is;
  useEffect(() => {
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
    // Written again, the note shown stays as it is until the new one comes, and Undo goes.
    setPart((was) => ({ ...was, ask: { is: 'writing', offer }, undo: undefined }));
    writing.write(id, contact.id, offer, stop.signal).then(
      (written) => {
        if (stop.signal.aborted) return;
        // Undo puts back the one it takes the place of as it is now, their edits in it.
        setPart((was) => ({
          ask: { is: 'asking', here: { offer } },
          note: written,
          undo: was.note,
          drawn: was.drawn + 1,
        }));
      },
      (error: unknown) => {
        if (stop.signal.aborted) return;
        if (error instanceof OfferChanged) {
          if (error.offer === undefined) read(true);
          else asking({ is: 'asking', here: { offer: error.offer }, pressed: true });
          return;
        }
        logger.error('Applications: a note couldn’t be written', error);
        const human = describeError(toProviderError(error), offer.ref);
        asking({
          is: 'failed',
          offer,
          words: `${human.title}. ${human.body}`,
          code: human.code,
          action: human.action,
        });
      },
    );
  };

  const putBack = () => {
    setPart((was) =>
      was.undo === undefined
        ? was
        : { ...was, note: was.undo, undo: undefined, drawn: was.drawn + 1 },
    );
  };

  const under = note !== undefined;
  const asked: Asked = {
    words: <AskWords ask={ask} said={said} shown={shown} under={under} />,
    control: (
      <AskControl
        ask={ask}
        said={said}
        under={under}
        wayOn={
          ask.is === 'failed' && (
            <WayOn
              action={ask.action}
              offer={ask.offer}
              variant={under ? 'link' : 'secondary'}
              onWrite={write}
              again={again}
              away={away}
            />
          )
        }
        onWrite={write}
        read={read}
      />
    ),
  };

  return (
    <section ref={part} className={styles['note']} aria-labelledby={named}>
      <h4 id={named} ref={heading} tabIndex={-1} className={styles['noteTitle']}>
        {noteHeading(contact.name)}
      </h4>
      {note === undefined ? (
        <>
          {asked.words}
          <div className={styles['noteWays']}>
            {asked.control}
            {/* Closed, the part stops any request it's running as it goes. */}
            <Button variant="link" onPress={onClose}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <Written
          note={note}
          to={contact.email}
          shown={shown}
          asked={asked}
          onUndo={undo === undefined ? undefined : putBack}
          onChange={(changed) => {
            setPart((was) => ({ ...was, note: changed, undo: undefined }));
          }}
          onClose={onClose}
        />
      )}
    </section>
  );
}

/** What asking is at: its words, above the buttons, and its control, among them. */
interface Asked {
  words?: ReactNode;
  control?: ReactNode;
}

/** What a press that sent nothing came to is said as it comes, and has the keyboard. */
function Line({ words, pressed }: { words: string; pressed: boolean }) {
  return pressed ? (
    <p role="status" tabIndex={-1} data-lands className={styles['noteSaid']}>
      {words}
    </p>
  ) : (
    <p className={styles['noteSaid']}>{words}</p>
  );
}

/**
 * Asking their AI, for the note or, `under` it, for another: the words above the buttons, saying
 * what writing it would be or what a press came to. Under the note, what it costs is on its button
 * alone, as a letter's is.
 */
function AskWords({
  ask,
  said,
  shown,
  under,
}: {
  ask: Ask;
  said: string;
  shown: Shown;
  under: boolean;
}) {
  switch (ask.is) {
    case 'reading':
      return (
        <div aria-hidden="true">
          <Skeleton type="body" width="long" />
        </div>
      );
    case 'unready':
      return <Failure error={ERRORS.noteUnready} className={styles['problem']} {...shown} />;
    case 'writing':
      return !under && <p className={styles['noteSaid']}>{noteWords(ask.offer)}</p>;
    case 'failed':
      return (
        <Failure
          error={{ words: ask.words, code: ask.code }}
          className={styles['problem']}
          {...shown}
        />
      );
    case 'asking': {
      const { here } = ask;
      const pressed = ask.pressed === true;
      if (here.offer !== undefined) {
        return (
          <>
            {pressed && <Line words={NOTHING_SENT} pressed />}
            {!under && (
              <p id={said} className={styles['noteSaid']}>
                {noteWords(here.offer)}
              </p>
            )}
          </>
        );
      }
      if (here.why !== undefined) {
        return <Line words={pressed ? NONE_CAN : noteWithoutAi(here.why)} pressed={pressed} />;
      }
      return <Line words={NOTHING_FOR_A_NOTE} pressed={pressed} />;
    }
  }
}

/** Asking their AI: the control among the buttons, for the note or, `under` it, for another. */
function AskControl({
  ask,
  said,
  under,
  wayOn,
  onWrite,
  read,
}: {
  ask: Ask;
  said: string;
  under: boolean;
  /** A failure's way on: another try at its price, the provider's page, or settings. */
  wayOn: ReactNode;
  onWrite: (offer: Offer) => void;
  read: () => void;
}) {
  switch (ask.is) {
    case 'reading':
      return null;
    case 'unready':
      return (
        <Button
          variant="secondary"
          data-lands
          onPress={() => {
            read();
          }}
        >
          Try again
        </Button>
      );
    case 'writing':
      return (
        <p role="status" tabIndex={-1} data-lands className={styles['noteWriting']}>
          <WaitWords>{WRITING_NOTE}</WaitWords>
        </p>
      );
    case 'failed':
      return wayOn;
    case 'asking': {
      const { here } = ask;
      if (here.offer !== undefined) {
        const { offer } = here;
        return (
          <NeedsInternet ai>
            <Button
              variant={under ? 'link' : 'primary'}
              aria-describedby={under ? undefined : said}
              onPress={() => {
                onWrite(offer);
              }}
            >
              {askButton(offer, under ? 'Write it again' : 'Write it')}
            </Button>
          </NeedsInternet>
        );
      }
      if (here.why !== undefined) {
        return (
          <ButtonLink variant="link" href={hrefOf('settings')}>
            {connectWords(here.why)}
          </ButtonLink>
        );
      }
      return <AddStory />;
    }
  }
}

/**
 * The note, written: the subject and the message, theirs to change, the way to Gmail, a copy, and
 * writing it again.
 */
function Written({
  note,
  to,
  shown,
  asked,
  onUndo,
  onChange,
  onClose,
}: {
  note: Note;
  to: string;
  shown: Shown;
  /** Writing it again: what it's at, above the buttons and among them. */
  asked: Asked;
  /** Puts back the note before this one, where there's one to put back. */
  onUndo: (() => void) | undefined;
  onChange: (note: Note) => void;
  onClose: () => void;
}) {
  const { subject, message, flags, planted } = note;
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
          onChange({ ...note, subject: value });
        }}
      />
      <Field
        label="Message"
        multiline
        value={message}
        autoComplete="off"
        onChange={(value) => {
          onChange({ ...note, message: value });
        }}
      />
      <FlagList flags={standing(flags, `${subject}\n${message}`)} />
      <WrittenForAnAI planted={planted} />
      {refused && <Failure error={ERRORS.noteNotCopied} className={styles['problem']} {...shown} />}
      {asked.words}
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
        {asked.control}
        {onUndo !== undefined && (
          <Button variant="link" onPress={onUndo}>
            Undo
          </Button>
        )}
        <Button variant="link" onPress={onClose}>
          Close
        </Button>
      </div>
      <p className={styles['noteSmall']}>{SENT_FROM_GMAIL}</p>
    </>
  );
}
