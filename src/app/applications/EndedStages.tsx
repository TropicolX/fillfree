import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { Stage } from '../../tracker/record';
import { figure } from '../../lib/written-in';
import { Button } from '../../ui/components/Button';
import { CountChip } from '../../ui/components/CountChip';
import { useGlide } from '../../ui/components/Glide';
import landed from '../../ui/components/landed.module.css';
import { CompanyMark } from '../CompanyMark';
import { type Card, type Column, STAGE_NAMES } from './board';
import styles from './ended.module.css';
import { type OnBoard, StageCards } from './StageCards';
import { useOpensUp } from './use-opens-up';

/*
 * The two stages an application ends at, off the road from Saved to Offer, as two short wells along
 * the board's foot (DESIGN 7, "What's ended, along the foot"): each its name, its count, the
 * companies of the last to come and "Show", which opens it down to its cards. In sight at the
 * window's foot while both are put away, so a card can be dropped on one from anywhere on the board.
 */

/** How many of the last to come show their company while they're put away. */
const COMPANIES = 6;

export function EndedStages({
  columns,
  ...board
}: OnBoard & {
  columns: readonly Column[];
}) {
  const [open, setOpen] = useState<ReadonlySet<Stage>>(new Set());
  const shelf = useRef<HTMLDivElement>(null);
  // The companies go into their cards as one opens, and the cards into their companies.
  useGlide();
  const reveal = useCallback(() => {
    shelf.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const shows = ({ stage, cards }: Column) => cards.length > 0 && open.has(stage);
  return (
    <div
      ref={shelf}
      data-glide-frame
      className={styles['ends']}
      data-at-foot={columns.some(shows) ? undefined : ''}
    >
      {columns.map((column) => (
        <EndedStage
          key={column.stage}
          {...board}
          column={column}
          open={shows(column)}
          onOpen={(opens) => {
            const others = [...open].filter((stage) => stage !== column.stage);
            setOpen(new Set(opens ? [...others, column.stage] : others));
          }}
          onReach={reveal}
        />
      ))}
    </div>
  );
}

function EndedStage({
  column: { stage, cards },
  open,
  onOpen,
  onReach,
  ...board
}: OnBoard & {
  column: Column;
  /** Whether its cards show. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Brings it into view. */
  onReach: () => void;
}) {
  const heading = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const well = useRef<HTMLDivElement>(null);
  const opens = useOpensUp(well, open);
  const { settled, onFocused } = board;
  const name = STAGE_NAMES[stage];
  const count = cards.length;
  // A card that takes focus here while they're put away takes it on what shows them.
  const arrived = !open && settled?.stage === stage && cards.some(({ id }) => id === settled.id);
  useEffect(() => {
    if (!arrived) return;
    toggle.current?.focus();
    onFocused();
  }, [arrived, onFocused]);
  return (
    <div ref={well} className={styles['end']} data-open={open || undefined}>
      <span className={styles['ground']} aria-hidden="true" />
      <div className={styles['endHead']}>
        <h3 id={heading} className={styles['endName']} data-none={count === 0 || undefined}>
          {name} {count === 0 ? <VisuallyHidden>0</VisuallyHidden> : <CountChip count={count} />}
        </h3>
        {count > 0 && (
          <>
            {!open && <Companies cards={cards.slice(0, COMPANIES)} />}
            <Button
              ref={toggle}
              variant="link"
              aria-label={
                open
                  ? `Hide ${name}`
                  : `Show ${name}, ${figure(count)} ${count === 1 ? 'application' : 'applications'}`
              }
              onPress={() => {
                opens();
                onOpen(!open);
              }}
            >
              {open ? 'Hide' : 'Show'}
            </Button>
          </>
        )}
      </div>
      <StageCards
        {...board}
        stage={stage}
        cards={open ? cards : []}
        heading={heading}
        layout="grid"
        className={styles['list']}
        onReach={onReach}
        empty={<VisuallyHidden>{count === 0 ? 'None yet' : 'Put away'}</VisuallyHidden>}
      />
    </div>
  );
}

/**
 * The companies of cards put away, each on its tile, which a card moved here goes into and comes
 * out of. Hidden from screen readers, as the count and "Show" say what's here.
 */
function Companies({ cards }: { cards: readonly Card[] }) {
  return (
    <span className={styles['companies']} aria-hidden="true">
      {cards.map(({ id, company, title }) => (
        <span
          key={id}
          data-glide={id}
          className={`${styles['tile'] ?? ''} ${landed['lands'] ?? ''}`}
        >
          <CompanyMark company={company ?? title} size="card" />
        </span>
      ))}
    </span>
  );
}

/** The ended stages' wells while the board is read: their names. */
export function EndedLoading({ stages }: { stages: readonly Stage[] }) {
  return (
    <div className={styles['ends']}>
      {stages.map((stage) => (
        <div key={stage} className={styles['end']}>
          <span className={styles['ground']} />
          <div className={styles['endHead']}>
            <p className={styles['endName']} data-none>
              {STAGE_NAMES[stage]}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
