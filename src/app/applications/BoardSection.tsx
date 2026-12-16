import { useCallback, useContext, useId, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { STAGES, type Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { GlideScope } from '../../ui/components/Glide';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast } from '../../ui/components/Toast';
import { type Card, columnsOf, STAGE_NAMES } from './board';
import styles from './board.module.css';
import { moveCard, type Moving, type Settled } from './board-moves';
import { StageColumn } from './StageColumn';
import { useSideways } from './use-sideways';

/*
 * "Your applications" on the Applications page (SPEC 4.11): "Download CSV" at the end of its
 * heading's line, then the tracker's board, a column for each of SPEC's seven stages, each
 * application a card in the one it stands at. Adding, importing and the weekly goal are in the
 * page's head.
 */

/** How long Undo waits for its card to show back in place, in milliseconds. */
const SETTLE_WAIT = 1_000;

export function BoardSection({
  cards,
  now,
  moving,
  returning,
  onReturned,
  onDownload,
}: {
  /** Every application as its card; nothing until they're read, "unread" where they can't be. */
  cards: readonly Card[] | 'unread' | undefined;
  now: number;
  moving: Moving;
  /**
   * The application whose card takes focus, where it is now: one whose page was just left, or
   * one just added.
   */
  returning?: string | undefined;
  /** Told once the card's focused. */
  onReturned?: () => void;
  /** Makes the CSV of every application and hands it to the browser. */
  onDownload?: () => void;
}) {
  const heading = useId();
  const shown = useContext(ShownAt);
  // The sides the board has more past, for its edges to fade there.
  const [sideways, more] = useSideways();
  // The card just moved or put back, which takes focus once it shows in its new place; and
  // what's waiting for that, told once it has, or after a while where it never shows.
  const [settled, setSettled] = useState<Settled>();
  const arrived = useRef<() => void>(undefined);
  const settle = useCallback(
    (at: Settled) =>
      new Promise<void>((resolve) => {
        const waited = setTimeout(resolve, SETTLE_WAIT);
        arrived.current = () => {
          clearTimeout(waited);
          resolve();
        };
        setSettled(at);
      }),
    [],
  );
  const focused = useCallback(() => {
    arrived.current?.();
    arrived.current = undefined;
    setSettled(undefined);
    onReturned?.();
  }, [onReturned]);
  // The card that takes focus: one just moved or put back, else the one whose page was left.
  const back =
    returning === undefined || typeof cards !== 'object'
      ? undefined
      : cards.find(({ id }) => id === returning);
  const focusOn = settled ?? (back === undefined ? undefined : { id: back.id, stage: back.stage });
  const onMove = (id: string, to: Stage) => {
    void moveCard(moving, id, to, { say: showToast, settled: settle });
  };
  return (
    <section data-glide className={styles['section']} aria-labelledby={heading}>
      <div className={styles['head']}>
        <h2 id={heading} className={styles['title']}>
          Your applications{' '}
          {typeof cards === 'object' && (
            <span className={styles['count']}>{cards.length.toLocaleString()}</span>
          )}
        </h2>
        {onDownload !== undefined && (
          <Button variant="link" onPress={onDownload}>
            Download CSV
          </Button>
        )}
      </div>
      {cards === undefined && <BoardLoading />}
      {cards === 'unread' && <Failure error={ERRORS.applicationsUnread} {...shown} />}
      {typeof cards === 'object' && (
        <div ref={sideways} className={styles['board']} data-more={more}>
          {/* Inside the scroll, so a card's place is read against what scrolls with it. */}
          <GlideScope className={styles['track']} ready pace="slow">
            {columnsOf(cards).map((column) => (
              <StageColumn
                key={column.stage}
                column={column}
                now={now}
                onMove={onMove}
                settled={focusOn}
                onFocused={focused}
              />
            ))}
          </GlideScope>
        </div>
      )}
    </section>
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
