import { type ReactNode, useEffect, useRef } from 'react';
import { Button as AriaButton, GridListItem } from 'react-aria-components';
import { STAGES, type Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { type Card, dayWords, STAGE_NAMES } from './board';
import styles from './board.module.css';

/*
 * An application on the tracker's board: its job, the company, the day, and "Move", whose menu
 * lists the other six stages. The card itself can be dragged to another column.
 */

export function BoardCard({
  card,
  now,
  onMove,
  focus,
  onFocused,
}: {
  card: Card;
  now: number;
  onMove: (id: string, to: Stage) => void;
  /** Whether it was just moved here, or put back: it takes focus, as it's in a new place. */
  focus: boolean;
  onFocused: () => void;
}) {
  const others = STAGES.filter((stage) => stage !== card.stage);
  return (
    <GridListItem id={card.id} textValue={card.title} className={styles['card']}>
      <CardFace card={card} now={now}>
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
          <MenuTrigger>
            <Button variant="link" aria-label={`Move: ${card.title}`}>
              Move
            </Button>
            <Menu
              label="Move to"
              items={[
                {
                  title: 'Move to',
                  items: others.map((stage) => ({ id: stage, label: STAGE_NAMES[stage] })),
                },
              ]}
              onAction={(id) => {
                const to = others.find((stage) => stage === id);
                if (to !== undefined) onMove(card.id, to);
              }}
            />
          </MenuTrigger>
        </span>
      </CardFace>
      {focus && <FocusRow onFocused={onFocused} />}
    </GridListItem>
  );
}

/** What a card shows, here and as it's dragged: its job, the company, and the day's line. */
export function CardFace({
  card,
  now,
  children,
}: {
  card: Card;
  now: number;
  /** What the day's line holds on its right. */
  children?: ReactNode;
}) {
  return (
    <div className={styles['face']}>
      <p className={styles['cardTitle']}>{card.title}</p>
      {card.company !== undefined && <p className={styles['company']}>{card.company}</p>}
      <div className={styles['dayLine']}>
        <p className={styles['day']}>{dayWords(card, now)}</p>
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
