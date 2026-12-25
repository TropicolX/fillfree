import type { CSSProperties } from 'react';
import type { Column } from './board';

/*
 * How the board shares its room (DESIGN 7, "The board on one screen"): a stage with nothing at it
 * is slim, and the rest goes to those with something to show.
 */

/** Whether a stage's column is slim: no card at it, and nothing to say of what `lands` there. */
export const isSlim = ({ cards }: Pick<Column, 'cards'>, lands?: string): boolean =>
  cards.length === 0 && lands === undefined;

/** The columns' widths for the board's grid, in order, as its styles have them. */
export const widthsOf = (slim: readonly boolean[]) =>
  ({
    '--columns': slim.map((each) => (each ? 'var(--slim)' : 'var(--wide)')).join(' '),
  }) as CSSProperties;
