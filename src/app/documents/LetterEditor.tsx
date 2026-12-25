import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { flushSync } from 'react-dom';
import { ERRORS, withCode } from '../../errors/errors';
import type { Frame } from '../../letters/frame';
import type { KeptLetter } from '../../letters/kept-letters';
import { logger } from '../../lib/logger';
import { type Landing, LandsOver, useDraftLanding } from '../../ui/components/DraftLanding';
import { showToast } from '../../ui/components/Toast';
import { useGrow } from '../../ui/grow';
import { linesLeft, type Start } from './letter-starts';
import { paragraphName } from './letter-words';
import type { Letters } from './letters';
import { LetterStarts } from './LetterStarts';
import styles from './letter-editor.module.css';

/*
 * A job's cover letter as it reads, edited in place: the date, who it's to, the greeting, each
 * paragraph, the sign-off and their name, each a box that grows with its words. What they type is
 * kept half a second after they stop, and at once as they leave the page or it's hidden; where it
 * can't be, they're told once, and their words stay for the visit. While their AI writes it, it
 * can't be changed, and a line says so in the paragraphs' place; a paragraph it writes again
 * can't be changed while it does, and the rest can. One with no words offers lines of theirs to
 * start with: one they press is written in as a draft lands, and the rest stay to add after it
 * until they type.
 */

/** How long after the last key their words are kept, in milliseconds. */
export const KEEP_AFTER = 500;

/** The most a line of the frame or a paragraph holds, as a letter is kept. */
const LINE_MOST = 1_000;
const WORDS_MOST = 10_000;
/** The most lines who it's to has, as a letter is kept. */
const TO_LINES = 10;

/** Their words as they are: the frame's and each paragraph's. */
export interface Words {
  readonly frame: Frame;
  readonly words: readonly string[];
}

/** What the page asks of the letter as it's shown. */
export interface LetterHandle {
  /** Keeps what's typed at once, before a request replaces it, and gives the words as they are. */
  keepNow: () => Words;
  /** Puts a paragraph's words in its place, as their AI wrote it again or Undo put it back. */
  place: (at: number, words: string) => void;
  /**
   * Puts the keyboard in the letter: in the paragraph at `at`; else on its line while it's
   * written, or in its first paragraph.
   */
  focus: (at?: number) => void;
}

export function LetterEditor({
  letter,
  edit,
  writing = false,
  rewriting,
  under,
  starts = [],
  onType,
  onWords,
  ref,
}: {
  letter: KeptLetter;
  edit: Letters['edit'];
  /** Whether their AI is writing it now. */
  writing?: boolean;
  /** The paragraphs their AI is writing again now, by where they are. */
  rewriting?: ReadonlySet<number>;
  /** What's under a paragraph, given its words as they are. */
  under?: (at: number, words: string) => ReactNode;
  /** The lines it can start with, while it has no words. */
  starts?: readonly Start[];
  /** Called as they type, each time, with the paragraph's place where it's in one. */
  onType?: (at?: number) => void;
  /** Called with the words as they're shown: as it starts, and each time they change. */
  onWords?: (words: Words) => void;
  ref?: Ref<LetterHandle>;
}) {
  const { jobId, profileId } = letter;
  const [shown, setShown] = useState<Words>(() => ({
    frame: letter.frame,
    words: letter.paragraphs.map(({ words }) => words),
  }));
  /** Their words as they are now, ahead of what's drawn, for the page to keep or replace. */
  const now = useRef(shown);
  /** What's typed and not yet kept, waiting for the keys to stop. */
  const waiting = useRef<{ words: Words; timer: number } | undefined>(undefined);
  /** Whether they've been told their words couldn't be kept, until some are again. */
  const told = useRef(false);

  const keep = useCallback(() => {
    const now = waiting.current;
    if (now === undefined) return;
    clearTimeout(now.timer);
    waiting.current = undefined;
    void edit(jobId, profileId, now.words)
      .catch((error: unknown) => {
        logger.error('Documents: a cover letter’s words couldn’t be kept', error);
        return false;
      })
      .then((kept) => {
        if (kept) {
          told.current = false;
          return;
        }
        if (told.current) return;
        told.current = true;
        showToast({ text: withCode(ERRORS.letterUnkept) });
      });
  }, [edit, jobId, profileId]);

  // Kept at once as the page is hidden, which may be the last it runs, and as it's left.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      keep();
    };
  }, [keep]);

  const sheet = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const show = useCallback((next: Words) => {
    now.current = next;
    setShown(next);
  }, []);
  useEffect(() => {
    onWords?.(shown);
  }, [shown, onWords]);
  useImperativeHandle(
    ref,
    () => ({
      keepNow: () => {
        keep();
        return now.current;
      },
      place: (at, words) => {
        const next = { ...now.current, words: now.current.words.with(at, words) };
        show(next);
        // Kept at once with the rest as typed, so words typed before it came aren't kept over it.
        if (waiting.current !== undefined) clearTimeout(waiting.current.timer);
        waiting.current = { words: next, timer: 0 };
        keep();
      },
      focus: (at) => {
        const paragraphs = sheet.current?.querySelectorAll<HTMLTextAreaElement>(
          'textarea[data-paragraph]',
        );
        (at === undefined ? (status.current ?? paragraphs?.[0]) : paragraphs?.[at])?.focus();
      },
    }),
    [keep, show],
  );

  const change = (next: Words, at?: number) => {
    onType?.(at);
    show(next);
    if (waiting.current !== undefined) clearTimeout(waiting.current.timer);
    waiting.current = { words: next, timer: window.setTimeout(keep, KEEP_AFTER) };
  };
  const { frame, words } = shown;
  const line = (part: 'date' | 'greeting' | 'signOff' | 'name', value: string) => {
    change({ frame: { ...frame, [part]: value }, words });
  };
  const own = letter.paragraphs.every(({ from }) => from === undefined);
  const landing = useDraftLanding();
  /** Their own letter is one box, with whatever paragraphs they put in it. */
  const [box] = own && words.length === 1 ? words : [];
  /** The lines still to add, while it holds nothing but some of them. */
  const left = box === undefined ? [] : linesLeft(starts, box);
  const add = ({ words: line }: Start) => {
    const before = box?.trim() === '' || box === undefined ? '' : `${box}\n\n`;
    const next = before + line;
    // In the box before it's focused, as its button goes with it.
    flushSync(() => {
      landing.start(before.length);
      change({ frame, words: [next] }, 0);
    });
    const letter = sheet.current?.querySelector<HTMLTextAreaElement>('textarea[data-paragraph]');
    letter?.focus();
    letter?.setSelectionRange(next.length, next.length);
  };

  return (
    <div ref={sheet} className={styles['letter']} data-theme="light" aria-busy={writing}>
      <Part
        name="Date"
        still={writing}
        value={frame.date}
        onChange={(value) => {
          line('date', value);
        }}
      />
      <Part
        name="Who it’s to"
        still={writing}
        lines
        value={frame.to.join('\n')}
        most={TO_LINES * (LINE_MOST + 1) - 1}
        onChange={(value) => {
          // Cut where a letter can't keep more, as a box cuts at its most: else none of it keeps.
          const to = value
            .split('\n')
            .slice(0, TO_LINES)
            .map((line) => line.slice(0, LINE_MOST));
          change({ frame: { ...frame, to }, words });
        }}
      />
      <Part
        name="Greeting"
        still={writing}
        value={frame.greeting}
        onChange={(value) => {
          line('greeting', value);
        }}
      />
      {writing ? (
        <p ref={status} role="status" tabIndex={-1} className={styles['writing']}>
          Your AI is writing your letter. It takes about half a minute.
        </p>
      ) : (
        <div className={styles['paragraphs']}>
          {words.map((paragraph, at) => (
            // A paragraph stays where it is: none is added or taken away here.
            <div key={at} className={styles['paragraph']}>
              <Part
                name={paragraphName(at)}
                paragraph
                still={rewriting?.has(at) === true}
                lines
                rows={box !== undefined && left.length === 0 ? 8 : 1}
                landing={landing}
                placeholder={own ? 'Write your letter here.' : undefined}
                most={WORDS_MOST}
                value={paragraph}
                onChange={(value) => {
                  change({ frame, words: words.with(at, value) }, at);
                }}
              />
              {under?.(at, paragraph)}
            </div>
          ))}
          {left.length > 0 && (
            <LetterStarts starts={left} begun={left.length < starts.length} onStart={add} />
          )}
        </div>
      )}
      <div className={styles['close']}>
        <Part
          name="Sign-off"
          still={writing}
          value={frame.signOff}
          onChange={(value) => {
            line('signOff', value);
          }}
        />
        <Part
          name="Your name"
          still={writing}
          placeholder="Your name"
          value={frame.name}
          onChange={(value) => {
            line('name', value);
          }}
        />
      </div>
    </div>
  );
}

/**
 * A part of the letter: a box as tall as its words, named for a screen reader as the letter has
 * no labels. A part of one line takes no new line, typed or pasted.
 */
function Part({
  name,
  value,
  onChange,
  lines = false,
  paragraph = false,
  still = false,
  rows = 1,
  landing,
  placeholder,
  most = LINE_MOST,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  lines?: boolean;
  /** One of the letter's paragraphs, for the keyboard to be put in the first. */
  paragraph?: boolean;
  /** Shown, not changed, as while their AI writes the letter. */
  still?: boolean;
  rows?: number;
  /** How a line they started with lands in it. */
  landing?: Landing;
  placeholder?: string | undefined;
  most?: number;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useGrow(box, value);
  return (
    <>
      <textarea
        ref={box}
        className={`${styles['part'] ?? ''} ${landing?.under ?? ''}`}
        aria-label={name}
        data-paragraph={paragraph || undefined}
        readOnly={still}
        rows={rows}
        placeholder={placeholder}
        maxLength={most}
        value={value}
        onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
          if (!lines && event.key === 'Enter') event.preventDefault();
        }}
        onChange={(event) => {
          const typed = event.target.value;
          onChange(lines ? typed : typed.replace(/\s*\n\s*/g, ' '));
        }}
      />
      {landing !== undefined && (
        <LandsOver landing={landing} box={box} words={value} look={styles['part']} />
      )}
    </>
  );
}
