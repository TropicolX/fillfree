import { type ReactNode, useEffect, useRef } from 'react';
import { Button as AriaButton, GridListItem } from 'react-aria-components';
import type { Stage } from '../../tracker/record';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { CompanyMark } from '../CompanyMark';
import { hrefOf } from '../router';
import { type Card, interviewWords, offersInterviewing, sinceWords, stepNote } from './board';
import styles from './board.module.css';
import { MoveMenu } from './MoveMenu';
import landed from '../../ui/components/landed.module.css';
import ways from '../../ui/components/row-ways.module.css';

/*
 * An application on the tracker's board (DESIGN 7, "The Applications head", step (c)): the
 * company's initials on its tile, its job, whose title opens its page, the company, its next
 * interview where one's coming, and short of Interviewing "Move to Interviewing" under it (DESIGN
 * 7, "A card"), a step due today or overdue on the highlighter with the card's edge in yellow,
 * then the day it came to its column and "Move", whose menu lists the other six stages, shown on
 * the card's hover or focus as the grip is. The card itself can be dragged to another column.
 */

export function BoardCard({
  card,
  now,
  onMove,
  focus,
  onFocused,
  offered,
}: {
  card: Card;
  now: number;
  onMove: (id: string, to: Stage) => void;
  /** Whether it was just moved here, or put back: it takes focus, as it's in a new place. */
  focus: boolean;
  onFocused: () => void;
  /** Whether it was just moved to Offer, for its pop; told once the pop has run. */
  offered?: { onDone: () => void } | undefined;
}) {
  // A step due today or overdue gives the card its yellow edge, as the next thing to do.
  const due = stepNote(card, now) !== undefined;
  return (
    <GridListItem
      id={card.id}
      data-glide={card.id}
      data-spans
      textValue={card.title}
      className={[styles['card'], landed['lands'], ways['row'], due && styles['due']]
        .filter(Boolean)
        .join(' ')}
    >
      <CardFace
        card={card}
        now={now}
        linked
        toInterviewing={
          offersInterviewing(card, now) ? (
            <Button
              variant="link"
              inLine
              aria-label={`Move to Interviewing: ${card.title}`}
              onPress={() => {
                onMove(card.id, 'interviewing');
              }}
            >
              Move to Interviewing
            </Button>
          ) : undefined
        }
      >
        <span className={styles['move']}>
          {/* Where a keyboard picks the card up, as React Aria's drag and drop has it; a pointer
              picks up the card itself, so this takes no pointer. */}
          <AriaButton slot="drag" className={styles['drag']}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="6" r="1.6" />
              <circle cx="15" cy="6" r="1.6" />
              <circle cx="9" cy="12" r="1.6" />
              <circle cx="15" cy="12" r="1.6" />
              <circle cx="9" cy="18" r="1.6" />
              <circle cx="15" cy="18" r="1.6" />
            </svg>
          </AriaButton>
          <span className={ways['later']}>
            <MoveMenu id={card.id} title={card.title} stage={card.stage} onMove={onMove} leaves />
          </span>
        </span>
      </CardFace>
      {focus && <FocusRow onFocused={onFocused} />}
      {offered !== undefined && <OfferedRow onDone={offered.onDone} />}
    </GridListItem>
  );
}

/**
 * What a card shows, here and as it's dragged: the company's tile, its job and the company, its
 * next interview, a step due by today, and the day's line.
 */
export function CardFace({
  card,
  now,
  linked = false,
  toInterviewing,
  children,
}: {
  card: Card;
  now: number;
  /** Whether its title opens its page: on the board, not as it's carried. */
  linked?: boolean;
  /** "Move to Interviewing" under its interview, on the board, not as it's carried. */
  toInterviewing?: ReactNode;
  /** What the day's line holds on its right. */
  children?: ReactNode;
}) {
  const note = stepNote(card, now);
  const coming = interviewWords(card, now);
  return (
    <div className={styles['face']}>
      <div className={styles['who']}>
        {card.company !== undefined && (
          <CompanyMark of={{ company: card.company, employers: card.employers }} size="card" />
        )}
        <div className={styles['names']}>
          <p className={styles['cardTitle']}>
            {linked ? (
              // Not dragged itself, as a link is by default: a drag from it carries the card.
              <a
                className={styles['open']}
                href={hrefOf('applications', card.id)}
                draggable={false}
              >
                {card.title}
              </a>
            ) : (
              card.title
            )}
          </p>
          {card.company !== undefined && <p className={styles['company']}>{card.company}</p>}
        </div>
      </div>
      {coming !== undefined && <p className={styles['coming']}>{coming}</p>}
      {toInterviewing !== undefined && <p className={styles['toInterviewing']}>{toInterviewing}</p>}
      {note !== undefined && (
        <p className={styles['note']}>
          <Highlighter size="label">{note}</Highlighter>
        </p>
      )}
      <div className={styles['dayLine']}>
        <p className={styles['day']}>{sinceWords(card, now)}</p>
        {children}
      </div>
    </div>
  );
}

/**
 * Gives focus to the row it's rendered in. React Aria renders a row's content apart from the
 * component that describes the row, and keeps the row's element to itself, so this is rendered
 * inside the row, where its effect runs once the row is in the page.
 */
function FocusRow({ onFocused }: { onFocused: () => void }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = mark.current?.closest<HTMLElement>('[role="row"]');
    row?.focus();
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    onFocused();
  }, [onFocused]);
  return <span ref={mark} hidden />;
}

/**
 * Marks the row it's rendered in as just moved to Offer, for its pop (DESIGN 7, "A move to
 * Offer"), and tells `onDone` once the pop has run. Rendered inside the row, as `FocusRow` is.
 */
function OfferedRow({ onDone }: { onDone: () => void }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = mark.current?.closest<HTMLElement>('[role="row"]');
    if (row === null || row === undefined) return;
    row.setAttribute('data-offered', '');
    // The row's own animation, not its band's, which is on its `::after`.
    const ended = (event: AnimationEvent) => {
      if (event.target === row && event.pseudoElement === '') onDone();
    };
    row.addEventListener('animationend', ended);
    return () => {
      row.removeEventListener('animationend', ended);
      row.removeAttribute('data-offered');
    };
  }, [onDone]);
  return <span ref={mark} hidden />;
}
