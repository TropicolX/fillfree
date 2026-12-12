import { useCallback, useContext, useId, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { STAGES, type Stage } from '../../tracker/record';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast } from '../../ui/components/Toast';
import { type Card, type Column, columnsOf, STAGE_NAMES } from './board';
import { BoardCard } from './BoardCard';
import styles from './board.module.css';
import { moveCard, type Moving, type Settled } from './board-moves';

/*
 * "Your applications" on the Applications page (SPEC 4.11): the tracker's board, a column for
 * each of SPEC's seven stages, each application a card in the one it stands at.
 */

export function BoardSection({
  cards,
  now,
  moving,
}: {
  /** Every application as its card; nothing until they're read, "unread" where they can't be. */
  cards: readonly Card[] | 'unread' | undefined;
  now: number;
  moving: Moving;
}) {
  const heading = useId();
  const shown = useContext(ShownAt);
  // The card just moved or put back, whose "Move" takes focus once it shows in its new place.
  const [settled, setSettled] = useState<Settled>();
  const focused = useCallback(() => {
    setSettled(undefined);
  }, []);
  const onMove = (card: Card, to: Stage) => {
    void moveCard(moving, card.id, to, { say: showToast, settled: setSettled });
  };
  return (
    <section className={styles['section']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['title']}>
        Your applications{' '}
        {typeof cards === 'object' && (
          <span className={styles['count']}>{cards.length.toLocaleString()}</span>
        )}
      </h2>
      {cards === undefined && <BoardLoading />}
      {cards === 'unread' && <Failure error={ERRORS.applicationsUnread} {...shown} />}
      {typeof cards === 'object' && (
        <div className={styles['board']}>
          {columnsOf(cards).map((column) => (
            <StageColumn
              key={column.stage}
              column={column}
              now={now}
              onMove={onMove}
              settled={settled}
              onFocused={focused}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function StageColumn({
  column: { stage, cards },
  now,
  onMove,
  settled,
  onFocused,
}: {
  column: Column;
  now: number;
  onMove: (card: Card, to: Stage) => void;
  settled: Settled | undefined;
  onFocused: () => void;
}) {
  const heading = useId();
  return (
    <div className={styles['column']}>
      <h3 id={heading} className={styles['columnTitle']}>
        {STAGE_NAMES[stage]}{' '}
        <span className={styles['count']}>{cards.length.toLocaleString()}</span>
      </h3>
      {cards.length > 0 && (
        <ol className={styles['cards']} aria-labelledby={heading}>
          {cards.map((card) => (
            <BoardCard
              key={card.id}
              card={card}
              now={now}
              onMove={onMove}
              focus={settled?.id === card.id && settled.stage === stage}
              onFocused={onFocused}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

/** The stages whose wells hold a card's shape while the board is read. */
const FILLED_WHILE_LOADING = new Set<Stage>(['saved', 'applied']);

/** The seven wells with their names, and two cards' shapes in each of the first two. */
function BoardLoading() {
  return (
    <Loading label="Loading your applications">
      <div className={styles['board']}>
        {STAGES.map((stage) => (
          <div key={stage} className={styles['column']}>
            <p className={styles['columnTitle']}>{STAGE_NAMES[stage]}</p>
            {FILLED_WHILE_LOADING.has(stage) && (
              <div className={styles['cards']}>
                {[0, 1].map((each) => (
                  <div key={each} className={styles['card']}>
                    <Skeleton type="body" width="long" />
                    <Skeleton type="small" width="medium" />
                    <Skeleton type="small" width="short" />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Loading>
  );
}
