import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ERRORS, withCode } from '../../errors/errors';
import type { Frame } from '../../letters/frame';
import type { KeptLetter } from '../../letters/kept-letters';
import { showToast } from '../../ui/components/Toast';
import { useGrow } from '../../ui/grow';
import { paragraphName } from './letter-words';
import type { Letters } from './letters';
import styles from './letter-editor.module.css';

/*
 * A job's cover letter as it reads, edited in place: the date, who it's to, the greeting, each
 * paragraph, the sign-off and their name, each a box that grows with its words. What they type is
 * kept half a second after they stop, and at once as they leave the page or it's hidden; where it
 * can't be, they're told once, and their words stay for the visit.
 */

/** How long after the last key their words are kept, in milliseconds. */
export const KEEP_AFTER = 500;

/** The most a line of the frame or a paragraph holds, as a letter is kept. */
const LINE_MOST = 1_000;
const WORDS_MOST = 10_000;
/** The most lines who it's to has, as a letter is kept. */
const TO_LINES = 10;

/** Their words as they are: the frame's and each paragraph's. */
interface Words {
  readonly frame: Frame;
  readonly words: readonly string[];
}

export function LetterEditor({ letter, edit }: { letter: KeptLetter; edit: Letters['edit'] }) {
  const { jobId, profileId } = letter;
  const [shown, setShown] = useState<Words>(() => ({
    frame: letter.frame,
    words: letter.paragraphs.map(({ words }) => words),
  }));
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
      .catch(() => false)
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

  const change = (next: Words) => {
    setShown(next);
    if (waiting.current !== undefined) clearTimeout(waiting.current.timer);
    waiting.current = { words: next, timer: window.setTimeout(keep, KEEP_AFTER) };
  };
  const { frame, words } = shown;
  const line = (part: 'date' | 'greeting' | 'signOff' | 'name', value: string) => {
    change({ frame: { ...frame, [part]: value }, words });
  };
  const own = letter.paragraphs.every(({ from }) => from === undefined);

  return (
    <div className={styles['letter']}>
      <Part
        name="Date"
        value={frame.date}
        onChange={(value) => {
          line('date', value);
        }}
      />
      <Part
        name="Who it’s to"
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
        value={frame.greeting}
        onChange={(value) => {
          line('greeting', value);
        }}
      />
      <div className={styles['paragraphs']}>
        {words.map((paragraph, at) => (
          <Part
            // A paragraph stays where it is: none is added or taken away here.
            key={at}
            name={paragraphName(at)}
            lines
            rows={own && words.length === 1 ? 8 : 1}
            placeholder={own ? 'Write your letter here.' : undefined}
            most={WORDS_MOST}
            value={paragraph}
            onChange={(value) => {
              change({ frame, words: words.map((was, here) => (here === at ? value : was)) });
            }}
          />
        ))}
      </div>
      <div className={styles['close']}>
        <Part
          name="Sign-off"
          value={frame.signOff}
          onChange={(value) => {
            line('signOff', value);
          }}
        />
        <Part
          name="Your name"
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
  rows = 1,
  placeholder,
  most = LINE_MOST,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  lines?: boolean;
  rows?: number;
  placeholder?: string | undefined;
  most?: number;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useGrow(box, value);
  return (
    <textarea
      ref={box}
      className={styles['part']}
      aria-label={name}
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
  );
}
