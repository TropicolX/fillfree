import { useCallback, useId, useRef } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { CountChip } from '../../ui/components/CountChip';
import { Blank } from '../../ui/components/Blank';
import { type Column, STAGE_NAMES } from './board';
import styles from './board.module.css';
import { type OnBoard, StageCards } from './StageCards';

/*
 * A stage's column on the tracker's board: its head, a segment of the stage track over its name
 * (DESIGN 7, "The board", the columns), and under it a well of its cards. One with nothing at it is
 * slim: its name, and a well to drop a card in (DESIGN 7, "The board on one screen").
 */

export function StageColumn({
  column: { stage, cards },
  slim,
  offered,
  welcome,
  ...board
}: OnBoard & {
  column: Column;
  /** Whether it's drawn slim: its name, and a well to drop a card in. */
  slim: boolean;
  /** The card just moved to Offer, for its pop, and what's told once the pop has run. */
  offered?: { id: string; onDone: () => void } | undefined;
  /** On an empty board, what lands in this column and how, under a card's slot. */
  welcome?: string | undefined;
}) {
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  // Brings the column into view by its heading, which brings its padding and ring with it.
  const reveal = useCallback(() => {
    title.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);
  // A card sent here, or away, is counted as it sets off, the count and the segment moving with it
  // as it travels (DESIGN 7, "Progress moves where it's seen").
  const count = cards.length;
  return (
    <div className={styles['column']} data-slim={slim || undefined}>
      <h3 data-glide id={heading} ref={title} className={styles['columnTitle']}>
        <StageSegment held={count > 0} />
        <span className={styles['name']}>
          {STAGE_NAMES[stage]}{' '}
          {count === 0 ? <VisuallyHidden>0</VisuallyHidden> : <CountChip count={count} />}
        </span>
      </h3>
      <div className={styles['well']}>
        <span data-glide data-spans className={styles['ground']} aria-hidden="true" />
        <StageCards
          {...board}
          stage={stage}
          cards={cards}
          heading={heading}
          onReach={reveal}
          offered={offered}
          empty={
            welcome === undefined ? (
              // Its well says it to anyone who sees it.
              <VisuallyHidden>None yet</VisuallyHidden>
            ) : (
              <div data-glide className={styles['welcome']}>
                <Blank className={styles['cardSlot']} />
                <p className={styles['none']}>{welcome}</p>
              </div>
            )
          }
        />
      </div>
    </div>
  );
}

/**
 * A column's segment of the stage track: whole where the column has any application (`held`), the
 * track's tint where it has none. Its count says it in words, so screen readers skip it.
 */
function StageSegment({ held }: { held: boolean }) {
  return (
    <span data-glide data-spans className={styles['segment']} aria-hidden="true">
      <span className={styles['filled']} {...(held && { 'data-held': '' })} />
    </span>
  );
}
