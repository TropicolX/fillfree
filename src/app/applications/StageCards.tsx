import { type ReactNode, useEffect, useRef } from 'react';
import {
  Collection,
  GridList,
  GridListHeader,
  GridListSection,
  isTextDropItem,
  useDragAndDrop,
} from 'react-aria-components';
import type { Stage } from '../../tracker/record';
import { type Card, isQuiet } from './board';
import { BoardCard, CardFace } from './BoardCard';
import styles from './board.module.css';
import type { Settled } from './board-moves';

/*
 * The cards at a stage of the tracker's board, each one that can be picked up and dropped on another
 * stage, by pointer or keyboard, as React Aria's drag and drop has it: down a column, those gone
 * quiet together at its foot (DESIGN 7, "Gone quiet"), or in an ended stage's well, where they can
 * be put away and a card dropped all the same.
 */

/** What a card carries while it's dragged: its application's id. */
export const CARD_TYPE = 'application/x-fillfree-card';

/** What every stage's cards need of the board. */
export interface OnBoard {
  now: number;
  onMove: (id: string, to: Stage) => void;
  /** Where a card stands that takes focus, once it's there. */
  settled: Settled | undefined;
  /** Told once it has. */
  onFocused: () => void;
}

export function StageCards({
  stage,
  cards,
  heading,
  layout = 'stack',
  className,
  empty,
  onReach,
  offered,
  now,
  onMove,
  settled,
  onFocused,
}: OnBoard & {
  stage: Stage;
  /** Those it shows: none where they're put away. */
  cards: readonly Card[];
  /** The stage's heading, which names it. */
  heading: string;
  /** Down a column, or several to a row. */
  layout?: 'stack' | 'grid';
  className?: string | undefined;
  /** What it holds with no cards in it. */
  empty: ReactNode;
  /** Brings it into view, as it takes focus with no card in it, or a card's carried over it. */
  onReach: () => void;
  /** The card just moved to Offer, for its pop, and what's told once the pop has run. */
  offered?: { id: string; onDone: () => void } | undefined;
}) {
  const list = useRef<HTMLDivElement>(null);
  // React Aria scrolls to a card it focuses, but not to an empty well it focuses.
  useEffect(() => {
    const well = list.current;
    if (well === null) return;
    const card = `.${styles['card'] ?? ''}`;
    const focused = ({ target }: FocusEvent) => {
      if (target instanceof Element && target.closest(card) === null) onReach();
    };
    well.addEventListener('focusin', focused);
    return () => {
      well.removeEventListener('focusin', focused);
    };
  }, [onReach]);
  const { dragAndDropHooks } = useDragAndDrop<Card>({
    getItems: (keys) => [...keys].map((key) => ({ [CARD_TYPE]: String(key) })),
    acceptedDragTypes: [CARD_TYPE],
    /*
     * A stage takes a card as a whole, to its top: there's no place between cards to aim for.
     * React Aria offers a stage no card of its own, so this is only asked of another one.
     */
    getDropOperation: () => 'move',
    onRootDrop: ({ items }) => {
      for (const item of items) {
        if (isTextDropItem(item) && item.types.has(CARD_TYPE)) {
          void item.getText(CARD_TYPE).then((id) => {
            onMove(id, stage);
          });
        }
      }
    },
    /*
     * Nor to the well a card carried from the keyboard would drop in, its focus events held back
     * while it's carried. A pointer finds its own way, the board scrolling at its edges.
     */
    onDropEnter: () => {
      if (dragAndDropHooks.isVirtualDragging?.() === true) onReach();
    },
    renderDragPreview: (items) => {
      const card = cards.find(({ id }) => id === items[0]?.[CARD_TYPE]);
      // As wide as the cards it's picked up from.
      const width = list.current
        ?.querySelector(`.${styles['card'] ?? ''}`)
        ?.getBoundingClientRect().width;
      return (
        <div className={styles['preview']} style={{ width }}>
          {card && <CardFace card={card} now={now} />}
        </div>
      );
    },
  });
  // The last to come are first, so the quiet ones are its last.
  const quiet = cards.filter((card) => isQuiet(card, now));
  const heard = cards.filter((card) => !quiet.includes(card));
  const listed = (some: readonly Card[]) => (
    // React Aria keeps each card as it rendered it until these change: the card to focus.
    <Collection items={some} dependencies={[settled?.id, settled?.stage, offered?.id]}>
      {(card) => (
        <BoardCard
          card={card}
          now={now}
          onMove={onMove}
          focus={settled?.id === card.id && settled.stage === stage}
          onFocused={onFocused}
          offered={stage === 'offer' && offered?.id === card.id ? offered : undefined}
        />
      )}
    </Collection>
  );
  return (
    <GridList
      ref={list}
      aria-labelledby={heading}
      layout={layout}
      dragAndDropHooks={dragAndDropHooks}
      keyboardNavigationBehavior="tab"
      className={[styles['cards'], className].filter(Boolean).join(' ')}
      renderEmptyState={() => empty}
    >
      {listed(heard)}
      {quiet.length > 0 && (
        <GridListSection className={styles['quiet'] ?? ''}>
          <GridListHeader data-glide className={styles['quietName'] ?? ''}>
            Quiet for 2 weeks or more
          </GridListHeader>
          {listed(quiet)}
        </GridListSection>
      )}
    </GridList>
  );
}
