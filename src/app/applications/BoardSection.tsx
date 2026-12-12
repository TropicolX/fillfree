import { useContext, useId } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { STAGES, type Stage } from '../../tracker/record';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { type Card, type Column, columnsOf, dayWords, STAGE_NAMES } from './board';
import styles from './board.module.css';

/*
 * "Your applications" on the Applications page (SPEC 4.11): the tracker's board, a column for
 * each of SPEC's seven stages, each application a card in the one it stands at.
 */

export function BoardSection({
  cards,
  now,
}: {
  /** Every application as its card; nothing until they're read, "unread" where they can't be. */
  cards: readonly Card[] | 'unread' | undefined;
  now: number;
}) {
  const heading = useId();
  const shown = useContext(ShownAt);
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
            <StageColumn key={column.stage} column={column} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}

function StageColumn({ column: { stage, cards }, now }: { column: Column; now: number }) {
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
            <li key={card.id} className={styles['card']}>
              <p className={styles['cardTitle']}>{card.title}</p>
              {card.company !== undefined && <p className={styles['company']}>{card.company}</p>}
              <p className={styles['day']}>{dayWords(card, now)}</p>
            </li>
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
