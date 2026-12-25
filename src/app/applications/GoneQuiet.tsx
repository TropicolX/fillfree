import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { useGlide } from '../../ui/components/Glide';
import { askFor, type Emailed, quietWords } from './gone-quiet';
import type { WritingToThem } from './writing-to-them';
import { WriteToThem } from './WriteToThem';
import styles from './application.module.css';

/*
 * An application gone quiet, first in its "Next steps" while it has no step left (DESIGN 7, "What's
 * next leads"): since when there's been no word, then what to do about it, asking someone or
 * moving it to Rejected. "Write to Ama Mensah" opens a note in the ways' place, and focus goes back
 * to it as the note closes. A step added while a note is open leaves the note where it is till it's
 * closed.
 */

/** What an application gone quiet says and does. */
export interface Quiet {
  /** When there was last word of it (`quietSince`). */
  since: number;
  company: string | undefined;
  contacts: readonly Contact[];
  /** Writing to someone on it (`writingToThem`). */
  writing: WritingToThem | undefined;
  /** Moves it to Rejected. */
  onReject: () => void;
  /** The part's title, which takes the keyboard where it's on something here as this goes. */
  title: RefObject<HTMLElement | null>;
}

export function GoneQuiet({
  id,
  quiet,
  now,
  idle,
}: {
  /** The application. */
  id: string;
  quiet: Quiet;
  now: number;
  /** Whether it has no step left to do. */
  idle: boolean;
}) {
  /** Who a note is being written to. */
  const [noting, setNoting] = useState<string>();
  const ask = askFor(quiet.contacts, quiet.company, quiet.writing !== undefined);
  // Gone from its contacts, or with no email any more, there's no one to write to; back again, as
  // with "Undo", they're written to at another press.
  const to = quiet.contacts.find(
    (each): each is Emailed => each.id === noting && each.email !== undefined,
  );
  if (noting !== undefined && to === undefined) setNoting(undefined);
  useGlide();
  if (!idle && to === undefined) return null;
  return (
    <Block
      quiet={quiet}
      now={now}
      note={
        to !== undefined &&
        quiet.writing !== undefined && (
          <WriteToThem
            id={id}
            contact={to}
            writing={quiet.writing}
            onClose={() => {
              setNoting(undefined);
            }}
          />
        )
      }
      ask={ask}
      onWrite={setNoting}
    />
  );
}

function Block({
  quiet: { since, company, onReject, title },
  now,
  note,
  ask,
  onWrite,
}: {
  quiet: Quiet;
  now: number;
  /** The note being written, in the ways' place. */
  note: ReactNode;
  ask: ReturnType<typeof askFor>;
  onWrite: (contact: string) => void;
}) {
  const block = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const element = block.current;
    const heading = title.current;
    return () => {
      if (element?.contains(document.activeElement) === true) heading?.focus();
    };
  }, [title]);
  // Closed from inside, the note takes the keyboard with it; closed as its contact is deleted, in
  // another part of the page, it doesn't.
  const open = note !== false;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body)
      opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    // It opens down to a note with what's under it, so nothing goes over the note's words.
    <div
      ref={block}
      data-glide
      data-opens
      data-noting={open || undefined}
      className={styles['quiet']}
    >
      <p className={styles['quietSince']}>{quietWords(company, since, now)}</p>
      {open ? (
        note
      ) : (
        <div className={styles['noteWays']}>
          {ask !== undefined &&
            ('to' in ask ? (
              <Button
                ref={opener}
                variant="secondary"
                onPress={() => {
                  onWrite(ask.to.id);
                }}
              >
                Write to {ask.to.name}
              </Button>
            ) : (
              <ButtonLink variant="secondary" href={ask.href} target="_blank" rel="noreferrer">
                {ask.words}
              </ButtonLink>
            ))}
          <Button variant="link" onPress={onReject}>
            Move to Rejected
          </Button>
        </div>
      )}
    </div>
  );
}
