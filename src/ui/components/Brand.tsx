import { useState, type ReactNode } from 'react';
import styles from './brand.module.css';
import { at, type Stagger } from './moment';

/** The mark: a white form field with a yellow fill and a caret (DESIGN.md section 3). */
function Mark() {
  return (
    <svg className={styles['mark']} viewBox="0 0 40 40" aria-hidden="true">
      <rect className={styles['field']} x="3" y="11" width="34" height="18" rx="6" />
      <rect className={styles['fill']} x="7" y="15" width="19" height="10" rx="3" />
      <rect className={styles['caret']} x="28.5" y="13.5" width="2.6" height="13" rx="1.3" />
    </svg>
  );
}

/**
 * The mark at work: one field after another being filled, for as long as a wait lasts (DESIGN.md
 * section 5.4). It's as big as the type it sits in, and at the end of each fill it's the logo. It
 * says nothing by itself, as its edge is faint on some grounds: words that say the wait are always
 * beside it. Under a brand ground (`data-surface="brand"`) it has the logo's own colours.
 *
 * In a button it goes by the button's own fill (`on`): the logo's colours on a fill of the brand's
 * or the destructive red, and its words' ink on a white or quiet one, whatever the ground round it.
 */
export function Filling({ on }: { on?: 'fill' | 'pill' } = {}) {
  return (
    <span className={styles['filling']} data-on={on} aria-hidden="true">
      <i />
    </span>
  );
}

/** The logo on a brand ground. The wordmark is text, so it is also the logo's name. */
export function Lockup() {
  return (
    <span className={styles['lockup']}>
      <Mark />
      fillfree
    </span>
  );
}

/**
 * The mark on its tile: the product's logo tile, night cobalt in dark mode; or, with `app`,
 * fillfree's app icon as a browser's toolbar shows it, cobalt in every theme.
 */
export function MarkTile({
  app = false,
  size,
}: {
  app?: boolean;
  /** As a browser shows the app's icon in a tab or a menu: 16 pixels. */
  size?: 'favicon';
}) {
  return (
    <span className={styles['tile']} data-app={app || undefined} data-size={size}>
      <Mark />
    </span>
  );
}

/** The logo in a panel header: the mark on its tile; or, with `wall`, larger, as on setup's. */
export function PanelLogo({ wall = false }: { wall?: boolean }) {
  return (
    <span className={styles['panelLogo']} data-wall={wall || undefined}>
      <MarkTile />
      fillfree
    </span>
  );
}

/**
 * The one highlighted word in a brand headline. `title` sizes it for a title-sized line, such as an
 * empty state's, and `label` for a short word in a line of text, such as a connected card's. With
 * `sweepAt`, it sweeps in behind the word that many staggers after the screen appears (SPEC 4.1's
 * moments), and a word given as text reads all the way: in the highlighter's ink where the yellow
 * has reached, and in the text's colour ahead of it.
 */
export function Highlighter({
  children,
  size = 'hero',
  sweepAt,
}: {
  children: ReactNode;
  size?: 'hero' | 'title' | 'step' | 'setup' | 'label';
  sweepAt?: Stagger;
}) {
  // A sweep begun is seen through, though whoever drew it stops asking for one (the next question's
  // row on "answer once", whose moment ends before its sweep does).
  const [sweep] = useState(sweepAt);
  // The copies are the sweep's alone. Once it's done, or once the word isn't text (a count rolling
  // as it changes), the word draws itself, so they never come back and sweep it again.
  const [swept, setSwept] = useState(false);
  const word = typeof children === 'string' ? children : undefined;
  if (sweep !== undefined && word === undefined && !swept) setSwept(true);
  return (
    <span
      className={styles['highlight']}
      data-size={size}
      {...(sweep === undefined ? {} : { 'data-sweep': '', ...at(sweep) })}
    >
      {children}
      {sweep !== undefined && !swept && word !== undefined && (
        // Drawn from an attribute, so the word is on the page, and read out, only once.
        <span
          className={styles['copies']}
          aria-hidden="true"
          onAnimationEnd={() => {
            setSwept(true);
          }}
        >
          <span className={styles['inked']} data-word={word} />
          <span className={styles['ahead']} data-word={word} />
        </span>
      )}
    </span>
  );
}
