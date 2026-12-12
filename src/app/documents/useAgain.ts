import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { describeError, type ErrorAction } from '../../ai/error-messages';
import { ProviderError, toProviderError } from '../../ai/errors';
import { OfferChanged, type Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import { ERRORS, withCode } from '../../errors/errors';
import type { KeptLetter, KeptParagraph } from '../../letters/kept-letters';
import { logger } from '../../lib/logger';
import { showToast } from '../../ui/components/Toast';
import type { LetterHandle } from './LetterEditor';
import type { LetterHere, Letters } from './letters';

/*
 * Their AI writing a letter's paragraphs again, each on its own: at a press, the paragraph as it
 * was kept for Undo till they type in it, and what a press came to said under it. A request
 * started before the page opened is followed here.
 */

/** Where a paragraph's last press left it; none where there's nothing to say under it. */
export type Again =
  | {
      state: 'writing';
      asked: Promise<KeptParagraph>;
      offer: Offer | undefined;
      /** What Undo puts back once it's here. */
      before: KeptParagraph | undefined;
    }
  | { state: 'undo'; before: KeptParagraph }
  /** `action` is the failure's own way on: another try, settings, or the provider's page. */
  | {
      state: 'failed';
      offer: Offer;
      words: string;
      code?: string | undefined;
      action?: ErrorAction | undefined;
    }
  /** What writing it again would be changed by the press, so nothing was sent. */
  | { state: 'offer changed'; offer: Offer }
  /** No AI of theirs could do it by the press. */
  | { state: 'none can'; why: NoRoute }
  /** Nothing was left to write it from by the press. */
  | { state: 'nothing' };

/** What a press that sent nothing comes to, as the letter is read again after. */
function sentNothing({ again, why, nothing }: LetterHere): Again | undefined {
  if (nothing === true) return { state: 'nothing' };
  if (again !== undefined) return { state: 'offer changed', offer: again };
  if (why !== undefined) return { state: 'none can', why };
  return undefined;
}

export function useAgain({
  letters,
  letter,
  started,
  editor,
  reread,
  onPress,
  onPlaced,
}: {
  letters: Letters;
  /** The letter as it's shown: what a paragraph is from, and its flags. */
  letter: KeptLetter;
  /** The paragraphs being written again as the page opened, by where they are. */
  started: ReadonlyMap<number, Promise<KeptParagraph>>;
  editor: RefObject<LetterHandle | null>;
  /** Reads what writing would be now, as the page does; none where the letter is gone. */
  reread: () => Promise<LetterHere | undefined>;
  /** Called at a press, before it's sent. */
  onPress: () => void;
  /** A paragraph put in its place: written again, or put back by Undo. */
  onPlaced: (at: number, paragraph: KeptParagraph, again: boolean) => void;
}) {
  const { jobId, profileId } = letter;
  const [agains, setAgains] = useState<ReadonlyMap<number, Again>>(
    () =>
      new Map(
        [...started].map(([at, asked]) => [
          at,
          { state: 'writing', asked, offer: undefined, before: undefined },
        ]),
      ),
  );
  /** Where the keyboard goes once what had it is gone: the paragraph at `at`. */
  const [focusAt, setFocusAt] = useState<{ at: number }>();
  /** The request each paragraph waits on, so one that's been left behind isn't followed. */
  const asking = useRef(new Map(started));
  const followed = useRef(new WeakSet<Promise<KeptParagraph>>());
  const open = useRef(true);

  const put = useCallback((at: number, next: Again | undefined) => {
    setAgains((now) => {
      const made = new Map(now);
      if (next === undefined) made.delete(at);
      else made.set(at, next);
      return made;
    });
  }, []);

  const follow = useCallback(
    (at: number, asked: Promise<KeptParagraph>, offer?: Offer, before?: KeptParagraph) => {
      if (followed.current.has(asked)) return;
      followed.current.add(asked);
      const mine = () => open.current && asking.current.get(at) === asked;
      const done = (next: Again | undefined) => {
        asking.current.delete(at);
        put(at, next);
      };
      asked.then(
        (placed) => {
          if (!mine()) return;
          editor.current?.place(at, placed.words);
          onPlaced(at, placed, true);
          done(before === undefined ? undefined : { state: 'undo', before });
          setFocusAt({ at });
          // Writing one again costs what it does now, with this one in the letter.
          void reread();
        },
        (error: unknown) => {
          if (!mine()) return;
          if (error instanceof OfferChanged) {
            const { offer: changedTo } = error;
            if (changedTo !== undefined) {
              done({ state: 'offer changed', offer: changedTo });
              void reread();
              return;
            }
            // Nothing could be sent, for one of several reasons: which is read again.
            void reread().then((now) => {
              if (mine()) done(now === undefined ? undefined : sentNothing(now));
            });
            return;
          }
          // Their AI logs its own failures; anything else is logged with its cause here.
          if (!(error instanceof ProviderError)) {
            logger.error('Documents: a paragraph couldn’t be written again', error);
          }
          // Asked before the page opened by an AI that's gone since: there's none to try again on.
          if (offer === undefined) {
            done(undefined);
            return;
          }
          const said = describeError(toProviderError(error), offer.ref);
          done({
            state: 'failed',
            offer,
            words: `${said.title}. ${said.body}`,
            code: said.code,
            action: said.action,
          });
        },
      );
    },
    [editor, onPlaced, put, reread],
  );

  useEffect(() => {
    open.current = true;
    for (const [at, asked] of asking.current) follow(at, asked);
    return () => {
      open.current = false;
    };
  }, [follow]);

  useEffect(() => {
    if (focusAt === undefined) return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    editor.current?.focus(focusAt.at);
  }, [focusAt, editor]);

  const press = (at: number, offered: Offer) => {
    const was = letter.paragraphs[at];
    if (was === undefined) return;
    // What they've typed is kept first, so it's what's written from and what Undo puts back.
    const words = editor.current?.keepNow().words[at] ?? was.words;
    const before = { ...was, words };
    onPress();
    const asked = letters.again(jobId, profileId, at, offered);
    asking.current.set(at, asked);
    put(at, { state: 'writing', asked, offer: offered, before });
    follow(at, asked, offered, before);
  };

  const undo = (at: number) => {
    const was = agains.get(at);
    if (was?.state !== 'undo') return;
    const { before } = was;
    editor.current?.place(at, before.words);
    onPlaced(at, before, false);
    put(at, undefined);
    setFocusAt({ at });
    void letters.putBack(jobId, profileId, at, before).then((placed) => {
      if (!placed) showToast({ text: withCode(ERRORS.letterUnrestored) });
    });
  };

  /** As they type in a paragraph, its Undo goes. */
  const typed = (at: number) => {
    if (agains.get(at)?.state === 'undo') put(at, undefined);
  };

  /** As the whole letter is written: none of what was said of its paragraphs holds. */
  const clear = () => {
    asking.current.clear();
    setAgains(new Map());
  };

  const rewriting = new Set(
    [...agains].filter(([, again]) => again.state === 'writing').map(([at]) => at),
  );
  return { agains, rewriting, press, undo, typed, clear };
}
