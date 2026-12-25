import { type Ref, useCallback, useContext, useId, useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import type { Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { GlideScope } from '../../ui/components/Glide';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast } from '../../ui/components/Toast';
import { type Card, columnsOf, ENDS, ROAD, STAGE_NAMES } from './board';
import styles from './board.module.css';
import { moveCard, type Moving, type Settled } from './board-moves';
import { isSlim, widthsOf } from './board-widths';
import { EndedLoading, EndedStages } from './EndedStages';
import { StageColumn } from './StageColumn';
import { type More, useSideways } from './use-sideways';
import { figure } from '../../lib/written-in';

/*
 * "Your applications" on the Applications page (SPEC 4.11): "Download CSV" at the end of its
 * heading's line, and the ways on while the board runs past an edge, then the tracker's board, each
 * application a card at the one of SPEC's seven stages it stands at: a column for each from Saved to
 * Offer, and under them the two it can end at. Adding, importing and the weekly goal are in the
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
  titleRef,
  welcome = false,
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
  /** Its heading, which takes focus as an application is deleted. */
  titleRef?: Ref<HTMLHeadingElement>;
  /**
   * The board of an empty page (DESIGN 7, "An empty page shows what comes"): its columns as they
   * will be, the first two saying what lands in them and how.
   */
  welcome?: boolean;
}) {
  const heading = useId();
  const shown = useContext(ShownAt);
  // The sides the board has more past, for its edges to fade there and a way past them to show.
  const [sideways, more, board] = useSideways();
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
  // The card just moved to Offer, for its pop (DESIGN 7, "A move to Offer"): set by a move alone,
  // so Undo putting one back there is quiet, and cleared by the next move or once it's run.
  const [offered, setOffered] = useState<string>();
  const popDone = useCallback(() => {
    setOffered(undefined);
  }, []);
  const onMove = (id: string, to: Stage) => {
    setOffered(to === 'offer' ? id : undefined);
    // Where it is now: "Move" gives a card no focus back on the board, as the card's expected to
    // leave (MoveMenu, `leaves`), so a move that can't be kept puts focus on the card where it is.
    const from =
      typeof cards === 'object' ? cards.find((card) => card.id === id)?.stage : undefined;
    void moveCard(moving, id, to, {
      say: showToast,
      settled: settle,
      unkept: () => {
        if (from !== undefined) void settle({ id, stage: from });
      },
    });
  };
  const stages = typeof cards === 'object' ? columnsOf(cards) : [];
  const road = stages
    .filter(({ stage }) => ROAD.includes(stage))
    .map((column) => {
      const lands = welcome ? WELCOMES[column.stage] : undefined;
      return { column, lands, slim: isSlim(column, lands) };
    });
  const onBoard = { now, onMove, settled: focusOn, onFocused: focused };
  return (
    <section data-glide className={styles['section']} aria-labelledby={heading}>
      <div className={styles['head']}>
        <h2 id={heading} ref={titleRef} tabIndex={-1} className={styles['title']}>
          Your applications{' '}
          {typeof cards === 'object' && (
            <span className={styles['count']}>{figure(cards.length)}</span>
          )}
        </h2>
        <div className={styles['tools']}>
          {onDownload !== undefined && (
            <Button variant="link" onPress={onDownload}>
              Download CSV
            </Button>
          )}
          {typeof cards === 'object' && more !== undefined && <Ways more={more} board={board} />}
        </div>
      </div>
      {cards === undefined && <BoardLoading />}
      {cards === 'unread' && <Failure error={ERRORS.applicationsUnread} {...shown} />}
      {typeof cards === 'object' && (
        <GlideScope className={styles['stages']} ready pace="slow">
          <div
            ref={sideways}
            className={styles['board']}
            data-more={more}
            data-fits={board !== null && more === undefined ? '' : undefined}
            style={widthsOf(road.map(({ slim }) => slim))}
          >
            {/* A frame inside the scroll, so a card's place is read against what scrolls with it. */}
            <div data-glide-frame className={styles['track']}>
              {road.map(({ column, lands, slim }) => (
                <StageColumn
                  key={column.stage}
                  {...onBoard}
                  column={column}
                  slim={slim}
                  offered={offered === undefined ? undefined : { id: offered, onDone: popDone }}
                  welcome={lands}
                />
              ))}
            </div>
          </div>
          <EndedStages {...onBoard} columns={stages.filter(({ stage }) => ENDS.includes(stage))} />
        </GlideScope>
      )}
    </section>
  );
}

/**
 * At the end of the heading's line while the board runs on past an edge: a round button each way,
 * its chevron pointing there, the one with nothing past it unavailable. The cue that there's more
 * to see, clear of every column, and for a pointer the way to it, a page of whole columns a press.
 * Hidden from screen readers and from Tab, which reach every column already, card by card.
 */
function Ways({ more, board }: { more: More; board: HTMLElement | null }) {
  return (
    // Hidden round the buttons, as React Aria's button keeps no aria-hidden of its own.
    <span className={styles['ways']} aria-hidden="true">
      {(['start', 'end'] as const).map((way) => (
        <AriaButton
          key={way}
          className={styles['onward']}
          data-way={way}
          excludeFromTabOrder
          isDisabled={more !== way && more !== 'both'}
          onPress={() => {
            if (board !== null) turnPage(board, way);
          }}
        >
          <svg viewBox="0 0 24 24">
            <path d="M9.5 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </AriaButton>
      ))}
    </span>
  );
}

/**
 * Scrolls the board a page towards `way`: the first column not wholly clear of that edge's fade
 * comes to just inside the other edge's, so the next ones show whole. Gliding, but for reduced
 * motion.
 */
function turnPage(board: HTMLElement, way: 'start' | 'end') {
  const box = board.getBoundingClientRect();
  const fade = parseFloat(getComputedStyle(board).scrollPaddingInlineStart) || 0;
  const columns = [...board.querySelectorAll(`.${CSS.escape(styles['column'] ?? '')}`)].map(
    (column) => column.getBoundingClientRect(),
  );
  // The first column cut by the fade it's moving towards, and not already at the other one: a
  // column wider than the gap between the fades is cut by both, and is passed.
  const next =
    way === 'end'
      ? columns.find(
          ({ left, right }) => right > box.right - fade + 1 && left > box.left + fade + 1,
        )
      : columns.findLast(
          ({ left, right }) => left < box.left + fade - 1 && right < box.right - fade - 1,
        );
  const clear = Math.max(box.width - 2 * fade, 1);
  const by =
    way === 'end'
      ? next === undefined
        ? clear
        : next.left - (box.left + fade)
      : next === undefined
        ? -clear
        : next.right - (box.right - fade);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  board.scrollBy({ left: by, behavior: still ? 'auto' : 'smooth' });
}

/** What lands in the first two columns of an empty board, and how. */
const WELCOMES: Partial<Record<Stage, string>> = {
  saved: 'Jobs you save land here.',
  applied: 'Send one with fillfree and it moves here by itself.',
};

/** The stages whose wells hold a card's shape while the board is read. */
const FILLED_WHILE_LOADING = new Set<Stage>(['saved', 'applied']);

/**
 * The five heads, their segments empty, over their wells, and two cards' shapes in each of the
 * first two, the others slim until there's a card for them, over the two ended stages' wells.
 */
function BoardLoading() {
  return (
    <Loading label="Loading your applications">
      <div className={styles['stages']}>
        <div
          className={styles['board']}
          style={widthsOf(ROAD.map((stage) => !FILLED_WHILE_LOADING.has(stage)))}
        >
          <div className={styles['track']}>
            {ROAD.map((stage) => {
              const filled = FILLED_WHILE_LOADING.has(stage);
              return (
                <div key={stage} className={styles['column']} data-slim={!filled || undefined}>
                  <p className={styles['columnTitle']}>
                    <span className={styles['segment']} />
                    <span className={styles['name']}>{STAGE_NAMES[stage]}</span>
                  </p>
                  <div className={styles['well']}>
                    <span className={styles['ground']} />
                    {filled && (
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
                </div>
              );
            })}
          </div>
        </div>
        <EndedLoading stages={ENDS} />
      </div>
    </Loading>
  );
}
