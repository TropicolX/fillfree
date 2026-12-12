import { useEffect, useRef } from 'react';
import { STAGES, type Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { type Card, dayWords, STAGE_NAMES } from './board';
import styles from './board.module.css';

/*
 * An application on the tracker's board: its job, the company, the day, and "Move", whose menu
 * lists the other six stages.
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
  onMove: (card: Card, to: Stage) => void;
  /** Whether it was just moved here, or put back: its "Move" takes focus, as the card's in a new place. */
  focus: boolean;
  onFocused: () => void;
}) {
  const move = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focus) return;
    move.current?.focus();
    move.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    onFocused();
  }, [focus, onFocused]);
  const others = STAGES.filter((stage) => stage !== card.stage);
  return (
    <li className={styles['card']}>
      <p className={styles['cardTitle']}>{card.title}</p>
      {card.company !== undefined && <p className={styles['company']}>{card.company}</p>}
      <div className={styles['dayLine']}>
        <p className={styles['day']}>{dayWords(card, now)}</p>
        <span className={styles['move']}>
          <MenuTrigger>
            <Button variant="link" ref={move} aria-label={`Move: ${card.title}`}>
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
                if (to !== undefined) onMove(card, to);
              }}
            />
          </MenuTrigger>
        </span>
      </div>
    </li>
  );
}
