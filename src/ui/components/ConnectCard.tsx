import { useId, type ReactNode } from 'react';
import { Highlighter } from './Brand';
import styles from './connect-card.module.css';
import { at } from './moment';
import moment from './moment.module.css';

/**
 * How a connect card looks: open to connect, connected, not something this device can use, or quiet,
 * for the ways in after the main ones.
 */
export type ConnectLook = 'open' | 'connected' | 'unavailable' | 'quiet';

/**
 * A card of its own, or a row of the list under the main ways in. Once connected, a row is a card
 * too: what's in use stands out from what isn't. A `tile` is one that's led by a question
 * (`question`), or the one in use drawn at a tile's sizes beside it.
 */
export type ConnectShape = 'card' | 'row' | 'tile';

/**
 * One way to give fillfree an AI, as onboarding's AI step lays them out (its reference): a title,
 * one plain line on what it is and what it costs, then its action. Once connected, a check sits in
 * the corner and "Connected" says how it's in use. One this device can't use is drawn dashed, with
 * no action, and its line says why. A quiet one is drawn on the page itself, with its action.
 * One that answers a question of the step's is a tile, led by the question, whose last words go on
 * the highlighter while its button is pointed at or it's connecting (DESIGN 6, "The AI step's two
 * answers are tiles").
 * Connected just now, its check pops and "Connected" sweeps in on the highlighter (SPEC 4.1's
 * medium moment, timed as the onboarding reference times it).
 */
export function ConnectCard({
  title,
  question,
  connecting = false,
  line,
  look = 'open',
  inUse,
  action,
  note,
  celebrate = false,
  level = 2,
  shape = 'card',
}: {
  title: string;
  /**
   * The question it answers, the words that go on the highlighter apart, at its end: "Paying for",
   * "ChatGPT?"; with none before them, `''`. Given, it's a tile led by the question, and its title
   * is its name to a screen reader.
   */
  question?: readonly [words: string, marked: string];
  /** Its button pressed, and nothing connected yet. */
  connecting?: boolean;
  /** What it is and what it costs, in one plain line (SPEC 4.1), or why it can't be used here. */
  line: ReactNode;
  look?: ConnectLook;
  /** Once connected, how it's in use: "using its free models". */
  inUse?: ReactNode;
  /** The card's button, or a line on what's happening now. */
  action?: ReactNode;
  /** A small line at the foot, such as what happens to what's sent. */
  note?: ReactNode;
  /** Connected just now, on this visit: the check pops and "Connected" sweeps in. */
  celebrate?: boolean;
  /** Its title's heading level: 3 where the cards sit under a section's own title. */
  level?: 2 | 3;
  shape?: ConnectShape;
}) {
  const id = useId();
  const Title = level === 3 ? 'h3' : 'h2';
  const asks = look === 'open' ? question : undefined;
  return (
    <div
      className={styles['card']}
      data-look={look}
      data-shape={
        asks !== undefined ? 'tile' : look === 'connected' && shape === 'row' ? 'card' : shape
      }
      data-connecting={connecting || undefined}
      role="group"
      {...(asks === undefined ? { 'aria-labelledby': id } : { 'aria-label': title })}
    >
      <div className={styles['head']}>
        <Title id={id} className={styles['title']}>
          {asks === undefined ? (
            title
          ) : (
            <>
              {asks[0] === '' ? '' : `${asks[0]} `}
              <span className={styles['marked']}>{asks[1]}</span>
            </>
          )}
        </Title>
        <p className={styles['line']}>{line}</p>
      </div>
      {look === 'connected' ? (
        <p className={styles['inUse']}>
          <Highlighter size="label" {...(celebrate ? { sweepAt: 1 as const } : {})}>
            Connected
          </Highlighter>{' '}
          {inUse}
        </p>
      ) : (
        note !== undefined && <div className={styles['note']}>{note}</div>
      )}
      {/* At the card's foot, so the buttons of a row of cards stand on one line, whatever each
          says above them; what happens to what's sent is said
          before the button that sends it. */}
      {(look === 'open' || look === 'quiet') && action !== undefined && (
        <div className={styles['action']}>{action}</div>
      )}
      {look === 'connected' && note !== undefined && <div className={styles['note']}>{note}</div>}
      {look === 'connected' && (
        <span
          className={`${styles['badge'] ?? ''} ${celebrate ? (moment['pop'] ?? '') : ''}`}
          aria-hidden="true"
          {...(celebrate ? at(0) : {})}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )}
    </div>
  );
}
