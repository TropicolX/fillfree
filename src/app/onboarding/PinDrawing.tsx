import type { ReactNode } from 'react';
import { MarkTile } from '../../ui/components/Brand';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import styles from './pin-drawing.module.css';
import type { Browser } from './pin-words';

/** What pins fillfree in each browser's extensions menu, as its step 2 names it, drawn. */
const CONTROLS: Readonly<Record<Browser, { name: string; drawing: ReactNode }>> = {
  chrome: { name: 'pin', drawing: <path d="M9 3h6M10 3v6l-3 4h10l-3-4V3M12 13v8" /> },
  edge: {
    name: 'eye',
    drawing: (
      <>
        <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
        <circle cx="12" cy="12" r="2.8" />
      </>
    ),
  },
  firefox: {
    name: 'gear',
    drawing: (
      <>
        <path d="M19 10l2.4.5v3L19 14l-.6 1.5 1.3 2.1-2.1 2.1-2.1-1.3L14 19l-.5 2.4h-3L10 19l-1.5-.6-2.1 1.3-2.1-2.1 1.3-2.1L5 14l-2.4-.5v-3L5 10l.6-1.5-1.3-2.1 2.1-2.1 2.1 1.3L10 5l.5-2.4h3L14 5l1.5.6 2.1-1.3 2.1 2.1-1.3 2.1z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
};

/**
 * The corner of a browser on "pin it", close up: the toolbar's right end, its address bar running
 * in from a faded edge. Before fillfree is pinned, its place is empty, the extensions menu's
 * puzzle piece is open, and the menu hangs from it over the page's ground, no page drawn, with
 * fillfree's row, the control that pins it
 * ringed: step 2, where people get lost, in `browser`'s own control, a ring going out from it
 * three times as the page comes in. Pinned, the menu has gone, its room with it, and fillfree's
 * button is there with a check; pinned on this visit, the menu fades as its room closes, the
 * button drops in, a ring pulses out from it, and the check pops (SPEC 4.1's medium moment). A
 * picture, so screen readers pass it by.
 */
export function PinDrawing({
  pinned,
  landing,
  browser,
}: {
  pinned: boolean;
  landing: boolean;
  browser: Browser;
}) {
  const control = CONTROLS[browser];
  return (
    <div className={styles['drawing']} aria-hidden="true">
      <div className={styles['window']}>
        <div className={styles['toolbar']}>
          <span className={styles['address']} />
          <span className={styles['slot']}>
            {pinned && (
              <>
                {landing && (
                  <span className={`${styles['ring'] ?? ''} ${moment['pulse'] ?? ''}`} {...at(2)} />
                )}
                <span className={landing ? moment['drop'] : undefined} {...(landing ? at(0) : {})}>
                  <MarkTile app />
                </span>
                <span
                  className={`${styles['badge'] ?? ''} ${landing ? (moment['pop'] ?? '') : ''}`}
                  {...(landing ? at(3) : {})}
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
              </>
            )}
          </span>
          <span className={styles['puzzle']} data-open={!pinned || undefined}>
            <svg viewBox="0 0 24 24">
              <path d="M9 5h2.4a1.6 1.6 0 1 1 3.2 0H17a1.5 1.5 0 0 1 1.5 1.5v2.4a1.6 1.6 0 1 1 0 3.2v2.4A1.5 1.5 0 0 1 17 16h-2.4a1.6 1.6 0 1 0-3.2 0H9a1.5 1.5 0 0 1-1.5-1.5v-2.4a1.6 1.6 0 1 0 0-3.2V6.5A1.5 1.5 0 0 1 9 5z" />
            </svg>
          </span>
          <span className={styles['avatar']} />
        </div>
      </div>
      {/* The menu's room: shut once pinned, closing as the menu goes on the visit it happens. */}
      <div
        className={styles['room']}
        data-shut={pinned || undefined}
        data-landing={landing || undefined}
      >
        <div className={styles['under']}>
          {(!pinned || landing) && (
            <div className={styles['menu']} data-menu="">
              <span className={styles['menuTitle']}>Extensions</span>
              <span className={styles['menuRow']}>
                <MarkTile app size="favicon" />
                <span className={styles['menuName']}>fillfree</span>
                <span className={styles['control']} data-control={control.name}>
                  <svg viewBox="0 0 24 24">{control.drawing}</svg>
                </span>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
