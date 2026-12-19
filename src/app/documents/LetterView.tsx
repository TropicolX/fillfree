import { type ReactNode, useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { OfferChanged, type Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import { ERRORS, withCode } from '../../errors/errors';
import type { KeptLetter, KeptParagraph } from '../../letters/kept-letters';
import { logger } from '../../lib/logger';
import { showToast } from '../../ui/components/Toast';
import { WrittenForAnAI } from '../WrittenForAnAI';
import styles from './documents-page.module.css';
import { isUnder, LetterAsk, type Step } from './LetterAsk';
import { type LetterHandle, LetterEditor, type Words } from './LetterEditor';
import editorStyles from './letter-editor.module.css';
import {
  againLandedWords,
  againPriceWords,
  isWritten,
  landedWords,
  leadWords,
} from './letter-words';
import type { LetterHere, Letters } from './letters';
import { ParagraphAgain } from './ParagraphAgain';
import { useAgain } from './useAgain';

/*
 * A job's letter for a profile, as its page shows it: the lead, their AI's part, and the letter,
 * edited in place. At their press their AI writes it, the old one kept until the new one comes,
 * which takes its place with Undo beside it until they type in it. A request started before the
 * page opened is followed here.
 */

/** A request for the letter, running: what it was asked as, and the letter it replaces. */
interface Running {
  readonly asked: Promise<KeptLetter>;
  readonly offer: Offer | undefined;
  /** What Undo puts back once it's written; none where there was nothing of theirs. */
  readonly before: Shown | undefined;
}

/** A letter as shown, and whether the posting or the profile has changed since it was written. */
interface Shown {
  readonly letter: KeptLetter;
  readonly changed: boolean;
}

/** What writing it would be, or why it can't be: nothing to write from, or no AI that can. */
interface Can {
  readonly offer: Offer | undefined;
  readonly why: NoRoute | undefined;
  readonly nothing: boolean;
  /** What writing one of its paragraphs again would be. */
  readonly again: Offer | undefined;
}

const canOf = ({ offer, why, nothing, again }: LetterHere): Can => ({
  offer,
  why,
  nothing: nothing === true,
  again,
});

/** What a press that sent nothing comes to, as it's read again after. */
function stepOf({ offer, why, nothing }: Can): Step {
  if (nothing) return { step: 'nothing' };
  if (offer !== undefined) return { step: 'offer changed', offer };
  if (why !== undefined) return { step: 'none can', why };
  return { step: 'settled' };
}

/** A letter with the words they've typed in it, as Undo would put it back. */
const withWords = (letter: KeptLetter, { frame, words }: Words): KeptLetter => ({
  ...letter,
  frame: { ...frame, to: [...frame.to] },
  paragraphs: letter.paragraphs.map((paragraph, at) => ({
    ...paragraph,
    words: words[at] ?? paragraph.words,
  })),
});

/** Whether a letter has anything of theirs in it to put back: their AI's, or words they typed. */
const hasAny = (letter: KeptLetter): boolean =>
  isWritten(letter) || letter.paragraphs.some(({ words }) => words.trim() !== '');

export function LetterView({
  here,
  letters,
  select,
  printed,
  onGone,
}: {
  here: LetterHere;
  letters: Letters;
  /** The select of profiles, under the lead, where there's more than one. */
  select?: ReactNode;
  /**
   * The letter as it prints, given its words as they are on the page: under it, or from 1280px in
   * a column beside it.
   */
  printed?: (words: Words) => ReactNode;
  /** Where the job, its posting's words or the profile went while it was open. */
  onGone: () => void;
}) {
  const [shown, setShown] = useState<Shown>({ letter: here.letter, changed: here.changed });
  /** The words on the page, for the letter as it prints: set again once typing lets it. */
  const [words, setWords] = useState<Words>(() => ({
    frame: here.letter.frame,
    words: here.letter.paragraphs.map((paragraph) => paragraph.words),
  }));
  const printing = useDeferredValue(words);
  /** What writing it would be now, or why it can't be, as it was last read. */
  const [can, setCan] = useState<Can>(() => canOf(here));
  const [step, setStep] = useState<Step>({ step: 'settled' });
  const [running, setRunning] = useState<Running | undefined>(() =>
    here.writing === undefined
      ? undefined
      : { asked: here.writing, offer: here.offer, before: undefined },
  );
  const [undo, setUndo] = useState<Shown>();
  /** Counted up each time a letter takes the one shown's place, so the editor starts on it. */
  const [drawn, setDrawn] = useState(0);
  /** For a screen reader, what came, as the paragraphs take the line's place. */
  const [landed, setLanded] = useState('');
  const editor = useRef<LetterHandle>(null);
  const { letter, changed } = shown;
  const { jobId, profileId } = letter;

  // What's read after a request is for the page as long as it's open, past the request's own end.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  /** What writing it would be now; none where the job, its posting's words or profile is gone. */
  const reread = useCallback(async () => {
    const now = await letters.open(jobId, profileId).catch((error: unknown) => {
      logger.warn('Documents: a cover letter couldn’t be read again', error);
      return undefined;
    });
    if (!open.current) return undefined;
    if (now === undefined) {
      onGone();
      return undefined;
    }
    setCan(canOf(now));
    return now;
  }, [letters, jobId, profileId, onGone]);

  useEffect(() => {
    if (running === undefined) return;
    let still = true;
    running.asked.then(
      (kept) => {
        if (!still) return;
        setRunning(undefined);
        setShown({ letter: kept, changed: false });
        setUndo(running.before);
        setDrawn((count) => count + 1);
        setLanded(landedWords(kept));
        // Writing it again costs what it does now, with what they made of the one before.
        void reread();
      },
      (error: unknown) => {
        if (!still) return;
        if (error instanceof OfferChanged) {
          const { offer: changedTo } = error;
          if (changedTo === undefined) {
            // Nothing could be sent, for one of several reasons: which is read again, and said
            // as the request ends, so the keyboard goes to it.
            void reread().then((now) => {
              if (!still) return;
              setRunning(undefined);
              if (now !== undefined) setStep(stepOf(canOf(now)));
            });
            return;
          }
          setRunning(undefined);
          setCan((was) => ({ ...was, offer: changedTo, why: undefined, nothing: false }));
          setStep({ step: 'offer changed', offer: changedTo });
          return;
        }
        setRunning(undefined);
        logger.error('Documents: a cover letter couldn’t be written', error);
        // Asked before the page opened by an AI that's gone since: there's none to try again on.
        if (running.offer === undefined) return;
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
      still = false;
    };
  }, [running, reread]);

  // Where a press left the keyboard with nothing, as its button went: on the line while it's
  // written, then in the letter. A failure's way on takes it in the ask.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    if (running === undefined) pressed.current = false;
    if (step.step !== 'settled') return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    editor.current?.focus();
  }, [running, step, drawn]);

  /** A paragraph in its place, as it's kept: written again, or put back. */
  const placed = useCallback((at: number, paragraph: KeptParagraph, again: boolean) => {
    setShown((was) => ({
      ...was,
      letter: { ...was.letter, paragraphs: was.letter.paragraphs.with(at, paragraph) },
    }));
    if (again) setLanded(againLandedWords(at));
  }, []);
  // A paragraph's press leaves what the whole letter's last press came to, so nothing writes the
  // whole letter over it while it's written.
  const leaveWhole = useCallback(() => {
    setUndo(undefined);
    setStep({ step: 'settled' });
  }, []);
  const paragraphs = useAgain({
    letters,
    letter,
    started: here.rewriting,
    editor,
    reread,
    onPress: leaveWhole,
    onPlaced: placed,
  });

  const write = (offered: Offer) => {
    // What they've typed is kept first, so it's what Undo puts back and the new letter isn't
    // kept over with it.
    const words = editor.current?.keepNow();
    const before = words === undefined ? shown : { ...shown, letter: withWords(letter, words) };
    pressed.current = true;
    setShown(before);
    setUndo(undefined);
    paragraphs.clear();
    setStep({ step: 'settled' });
    setRunning({
      asked: letters.write(jobId, profileId, offered),
      offer: offered,
      before: hasAny(before.letter) ? before : undefined,
    });
  };

  const putBack = () => {
    if (undo === undefined) return;
    pressed.current = true;
    setShown(undo);
    setUndo(undefined);
    paragraphs.clear();
    setDrawn((count) => count + 1);
    void letters.restore(undo.letter).then((restored) => {
      if (!restored) showToast({ text: withCode(ERRORS.letterUnrestored) });
    });
  };

  const typed = (at?: number) => {
    setUndo(undefined);
    if (at !== undefined) paragraphs.typed(at);
  };

  const written = isWritten(letter);
  const under = isUnder(written, changed);
  const asking = {
    written,
    changed,
    ...can,
    step,
    undo: undo !== undefined,
    waiting: paragraphs.rewriting.size > 0,
    onWrite: write,
    onUndo: putBack,
  };
  const ask = running === undefined && <LetterAsk {...asking} />;
  const anyAgain = letter.paragraphs.some(({ from }) => from !== undefined);
  return (
    <>
      <p className={styles['lead']}>{leadWords(letter)}</p>
      <div className={styles['written']}>
        <div className={styles['controls']}>
          {select}
          {!under && ask}
          {running === undefined && anyAgain && can.again !== undefined && (
            <p className={editorStyles['price']}>{againPriceWords(can.again)}</p>
          )}
          <WrittenForAnAI planted={letter.planted} />
          <LetterEditor
            key={drawn}
            ref={editor}
            letter={letter}
            edit={letters.edit}
            writing={running !== undefined}
            rewriting={paragraphs.rewriting}
            under={(at, words) => {
              const paragraph = letter.paragraphs[at];
              return (
                paragraph !== undefined && (
                  <ParagraphAgain
                    at={at}
                    paragraph={paragraph}
                    words={words}
                    again={paragraphs.agains.get(at)}
                    offer={can.again}
                    onAgain={paragraphs.press}
                    onUndo={paragraphs.undo}
                  />
                )
              );
            }}
            onType={typed}
            onWords={setWords}
          />
          {under && ask}
        </div>
        {printed?.(printing)}
      </div>
      <VisuallyHidden>
        <p role="status">{landed}</p>
      </VisuallyHidden>
    </>
  );
}
