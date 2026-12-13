import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Words kept as they're typed, as an application's notes are (DESIGN 7, "Saving"): a second after
 * the last key, and at once as they leave the box, as the page is hidden, and as it's left. Where
 * a save isn't kept, the words stay where they are and `unsaved` says so until one is; it's tried
 * again as they leave the box or the page, unless they've typed more since. Only the last save's
 * ending is said.
 */

/** How long after the last key what's typed is kept, in milliseconds. */
export const KEEP_AFTER = 1_000;

export interface KeptAsTyped {
  /** What's in the box. */
  typed: string;
  /** Their words as they type them, kept a moment after the last key. */
  type: (words: string) => void;
  /** Keeps what's waiting at once, as they leave the box. */
  keep: () => void;
  /** The last save wasn't kept. */
  unsaved: boolean;
}

/**
 * Starts from `start`, what's kept as the box opens. `save` keeps the words and says whether it
 * did, never rejecting; it logs why where it didn't. A new `save` keeps what's waiting with the
 * one before as it goes.
 */
export function useKeptAsTyped(
  start: string,
  save: (words: string) => Promise<boolean>,
): KeptAsTyped {
  const [typed, setTyped] = useState(start);
  const [unsaved, setUnsaved] = useState(false);
  /** What's typed and not yet kept, waiting for the keys to stop. */
  const waiting = useRef<{ words: string; timer: number } | undefined>(undefined);
  /** How many saves were asked for, so only the last one's ending is said. */
  const asked = useRef(0);

  const keep = useCallback(() => {
    const now = waiting.current;
    if (now === undefined) return;
    clearTimeout(now.timer);
    waiting.current = undefined;
    asked.current += 1;
    const mine = asked.current;
    void save(now.words).then((kept) => {
      if (mine !== asked.current) return;
      setUnsaved(!kept);
      // Tried again as they leave the box or the page, unless they've typed more since.
      if (!kept) waiting.current ??= { words: now.words, timer: 0 };
    });
  }, [save]);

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

  const type = (words: string) => {
    setTyped(words);
    if (waiting.current !== undefined) clearTimeout(waiting.current.timer);
    waiting.current = { words, timer: window.setTimeout(keep, KEEP_AFTER) };
  };
  return { typed, type, keep, unsaved };
}
