import { useCallback, useEffect, useId, useRef } from 'react';
import { GridList, isTextDropItem, useDragAndDrop, VisuallyHidden } from 'react-aria-components';
import type { Stage } from '../../tracker/record';
import { CountChip } from '../../ui/components/CountChip';
import { Slot } from '../../ui/components/Slot';
import { type Card, type Column, STAGE_NAMES } from './board';
import { BoardCard, CardFace } from './BoardCard';
import styles from './board.module.css';
import type { Settled } from './board-moves';

/*
 * A stage's column on the tracker's board: its head, a segment of the stage track over its name
 * (DESIGN 7, "The board", the columns), and under it a well of its cards, each one that can be
 * picked up and dropped on another column, by pointer or keyboard, as React Aria's drag and drop
 * has it. One with nothing at it is slim: its name, and a well to drop a card in (DESIGN 7, "The
 * board on one screen").
 */

/** What a card carries while it's dragged: its application's id. */
export const CARD_TYPE = 'application/x-fillfree-card';

export function StageColumn({
  column: { stage, cards },
  slim,
  now,
  onMove,
  settled,
  onFocused,
  offered,
  welcome,
}: {
  column: Column;
  /** Whether it's drawn slim: its name, and a well to drop a card in. */
  slim: boolean;
  now: number;
  onMove: (id: string, to: Stage) => void;
  settled: Settled | undefined;
  onFocused: () => void;
  /** The card just moved to Offer, for its pop, and what's told once the pop has run. */
  offered?: { id: string; onDone: () => void } | undefined;
  /** On an empty board, what lands in this column and how, under a card's slot. */
  welcome?: string | undefined;
}) {
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const column = useRef<HTMLDivElement>(null);
  // Brings the column into view by its heading, which brings its padding and ring with it.
  const reveal = useCallback(() => {
    title.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);
  // React Aria scrolls to a card it focuses, but not to an empty well it focuses.
  useEffect(() => {
    const well = column.current;
    if (well === null) return;
    const card = `.${styles['card'] ?? ''}`;
    const focused = ({ target }: FocusEvent) => {
      if (target instanceof Element && target.closest(card) === null) reveal();
    };
    well.addEventListener('focusin', focused);
    return () => {
      well.removeEventListener('focusin', focused);
    };
  }, [reveal]);
  const { dragAndDropHooks } = useDragAndDrop<Card>({
    getItems: (keys) => [...keys].map((key) => ({ [CARD_TYPE]: String(key) })),
    acceptedDragTypes: [CARD_TYPE],
    /*
     * A column takes a card as a whole, to its top: there's no place between cards to aim for.
     * React Aria offers a column no card of its own, so this is only asked of another column.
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
      if (dragAndDropHooks.isVirtualDragging?.() === true) reveal();
    },
    renderDragPreview: (items) => {
      const card = cards.find(({ id }) => id === items[0]?.[CARD_TYPE]);
      // As wide as the cards it's picked up from.
      const width = column.current?.querySelector('[role="row"]')?.getBoundingClientRect().width;
      return (
        <div className={styles['preview']} style={{ width }}>
          {card && <CardFace card={card} now={now} />}
        </div>
      );
    },
  });
  // A card sent here, or away, is counted as it sets off, the count and the segment moving with it
  // as it travels (DESIGN 7, "Progress moves where it's seen").
  const count = cards.length;
  return (
    <div ref={column} className={styles['column']} data-slim={slim || undefined}>
      <h3 data-glide id={heading} ref={title} className={styles['columnTitle']}>
        <StageSegment stage={stage} held={count > 0} />
        <span className={styles['name']}>
          {STAGE_NAMES[stage]}{' '}
          {count === 0 ? <VisuallyHidden>0</VisuallyHidden> : <CountChip count={count} />}
        </span>
      </h3>
      <div className={styles['well']}>
        <span data-glide data-spans className={styles['ground']} aria-hidden="true" />
        <GridList
          aria-labelledby={heading}
          items={cards}
          // React Aria keeps each card as it rendered it until these change: the card to focus.
          dependencies={[settled?.id, settled?.stage, offered?.id]}
          dragAndDropHooks={dragAndDropHooks}
          keyboardNavigationBehavior="tab"
          className={styles['cards']}
          renderEmptyState={() =>
            welcome === undefined ? (
              // Its well says it to anyone who sees it.
              <VisuallyHidden>None yet</VisuallyHidden>
            ) : (
              <div data-glide className={styles['welcome']}>
                <Slot className={styles['cardSlot']} />
                <p className={styles['none']}>{welcome}</p>
              </div>
            )
          }
        >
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
        </GridList>
      </div>
    </div>
  );
}

/** The stages an application ends at, off the way from Saved to Offer. */
const ENDS = new Set<Stage>(['rejected', 'withdrawn']);

/**
 * A column's segment of the stage track: whole where the column has any application (`held`),
 * the track's tint where it has none. In the done colour on the way, in the muted ink at an end, as the
 * track draws them. Its count says it in words, so screen readers skip it.
 */
function StageSegment({ stage, held }: { stage: Stage; held: boolean }) {
  return (
    <span
      data-glide
      data-spans
      className={styles['segment']}
      aria-hidden="true"
      {...(ENDS.has(stage) && { 'data-end': '' })}
    >
      <span className={styles['filled']} {...(held && { 'data-held': '' })} />
    </span>
  );
}
