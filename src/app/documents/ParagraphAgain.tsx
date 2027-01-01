import { type ReactNode, useEffect, useRef } from 'react';
import type { Offer } from '../../ai/offer';
import { Failure } from '../../errors/Failure';
import type { KeptParagraph } from '../../letters/kept-letters';
import { standing } from '../../letters/held';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { WaitWords } from '../../ui/components/Waiting';
import { hrefOf } from '../router';
import { FlagList } from './FlagList';
import styles from './letter-editor.module.css';
import { AddStory, WayOn, WriteButton } from './LetterAsk';
import {
  connectWords,
  NONE_CAN,
  NOTHING_SENT,
  NOTHING_TO_WRITE_FROM,
  WRITING_AGAIN,
} from './letter-words';
import type { Again } from './useAgain';

/*
 * Under a paragraph their AI wrote: why it was flagged, while what it's about is still in its
 * words; then "Write this again", quiet till the paragraph is hovered or has the keyboard, with
 * Undo beside it once it's written again; or what a press came to, with its way on.
 */
export function ParagraphAgain({
  at,
  paragraph,
  words,
  again,
  offer,
  onAgain,
  onUndo,
}: {
  at: number;
  /** The paragraph as kept: what it's from, and its flags. */
  paragraph: KeptParagraph;
  /** Its words as they are. */
  words: string;
  again: Again | undefined;
  /** What writing it again would be, where an AI of theirs can. */
  offer: Offer | undefined;
  onAgain: (at: number, offer: Offer) => void;
  onUndo: (at: number) => void;
}) {
  // Where a press left the keyboard with nothing, as its button went, what it came to has it.
  const retry = useRef<HTMLButtonElement>(null);
  const away = useRef<HTMLAnchorElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (again === undefined || again.state === 'undo') return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    (retry.current ?? away.current ?? note.current)?.focus();
  }, [again]);

  if (paragraph.from === undefined) return null;
  const write = (offered: Offer) => {
    onAgain(at, offered);
  };
  const said = (words: ReactNode) => (
    <p ref={note} role="status" tabIndex={-1} className={styles['underSaid']}>
      {words}
    </p>
  );

  let shown;
  if (again?.state === 'writing') {
    shown = said(<WaitWords>{WRITING_AGAIN}</WaitWords>);
  } else if (again?.state === 'failed') {
    shown = (
      <>
        <Failure
          error={{ words: again.words, code: again.code }}
          className={styles['underProblem']}
          step="documents"
        />
        <WayOn
          action={again.action}
          offer={again.offer}
          variant="link"
          onWrite={write}
          again={retry}
          away={away}
        />
      </>
    );
  } else if (again?.state === 'offer changed') {
    shown = (
      <>
        {said(NOTHING_SENT)}
        <WriteButton offer={again.offer} word="Write this again" variant="link" onWrite={write} />
      </>
    );
  } else if (again?.state === 'none can') {
    shown = (
      <>
        {said(NONE_CAN)}
        <ButtonLink variant="link" href={hrefOf('settings')}>
          {connectWords(again.why)}
        </ButtonLink>
      </>
    );
  } else if (again?.state === 'nothing') {
    shown = (
      <>
        {said(NOTHING_TO_WRITE_FROM)}
        <AddStory />
      </>
    );
  } else if (offer !== undefined || again?.state === 'undo') {
    const undo = again?.state === 'undo';
    shown = (
      <>
        {offer !== undefined && (
          // With Undo beside it, it's there for the eye too.
          <span className={undo ? styles['write'] : [styles['write'], styles['quiet']].join(' ')}>
            <NeedsInternet ai>
              <Button
                variant="link"
                onPress={() => {
                  write(offer);
                }}
              >
                Write this again
              </Button>
            </NeedsInternet>
          </span>
        )}
        {undo && (
          <Button
            variant="link"
            onPress={() => {
              onUndo(at);
            }}
          >
            Undo
          </Button>
        )}
      </>
    );
  }
  return (
    <>
      <FlagList flags={standing(paragraph.flags, words)} />
      {shown !== undefined && <div className={styles['under']}>{shown}</div>}
    </>
  );
}
