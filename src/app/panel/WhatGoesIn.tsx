import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Button } from '../../ui/components/Button';
import { cameWords } from '../applications/answer-words';
import { detailsIn } from './details';
import type { Proposed as Row } from './proposed';
import styles from './application.module.css';
import { writtenIn } from '../../lib/written-in';

/** Under a value fillfree shows for review, here and on Profiles' form. */
export const UNSURE = 'fillfree isn’t sure of this. Check it once it’s in.';

/**
 * A value as a person reads it: a date written as one ("2027-03-01") in words, as their browser's
 * English writes one ("1 March 2027", "March 1, 2027"), held together on one line; anything
 * else as it is. The page shows a date its own way.
 */
function readable(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const at = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return value;
  return new Intl.DateTimeFormat(writtenIn(), { dateStyle: 'long', timeZone: 'UTC' })
    .format(at)
    .replace(/\s/g, '\u00a0');
}

/**
 * What a run will put in, before the person says "Fill it" (SPEC 4.7: "shows the proposed
 * values, and fills them only after the user confirms"): a row a field, its question whole in the
 * form's words over what goes in. What fillfree isn't sure of is on the highlighter, as on
 * "check your profile", with a line saying so; an answer kept from an earlier form has a line
 * saying that. "Fill it" under it is the yes. Once they've had fillfree fill a form (`fold`),
 * what it takes from their contact details is one row, "Your details", until "Show them" (DESIGN
 * 7, "What goes in, folded once they've filled a form").
 */
export function WhatGoesIn({ rows, fold = false }: { rows: readonly Row[]; fold?: boolean }) {
  const heading = useId();
  const [shown, setShown] = useState(false);
  // Shown at their press, the rows take the keyboard from the link that's gone, at the first.
  const first = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (shown) first.current?.focus();
  }, [shown]);
  if (rows.length === 0) return null;
  const details = fold ? detailsIn(rows) : undefined;
  return (
    <section className={styles['left']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['leftTitle']}>
        What goes in
      </h2>
      <ul className={styles['leftList']}>
        {rows.map((row) => {
          if (details?.ids.has(row.id) !== true) return <Value key={row.id} {...row} />;
          if (shown) {
            return (
              <Value key={row.id} {...row} {...(row.id === details.at ? { at: first } : {})} />
            );
          }
          if (row.id !== details.at) return null;
          return (
            <li key={row.id} className={styles['leftItem']}>
              {/* "Show them" at the end of the line over the details, as "Show all" ends a
                  folded log's line. */}
              <span className={styles['detailsHead']}>
                <span className={styles['why']}>Your details</span>
                <span className={styles['showThem']}>
                  <Button
                    variant="link"
                    onPress={() => {
                      setShown(true);
                    }}
                  >
                    Show them
                  </Button>
                </span>
              </span>
              <span className={styles['question']}>{details.line}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One field's row: its question over what goes in, and what's said of it. */
function Value({
  asked,
  value,
  sure,
  from,
  company,
  said,
  at,
}: Row & { at?: RefObject<HTMLLIElement | null> }) {
  return (
    <li ref={at} tabIndex={at === undefined ? undefined : -1} className={styles['leftItem']}>
      {/* The question whole, as "Still to do on the page" shows it: on a row it's the label, and
          a cut can drop what the answer means. */}
      <span className={styles['why']}>{asked}</span>
      <span className={styles['question']}>
        <span className={sure ? undefined : styles['doubt']}>{readable(value)}</span>
      </span>
      {/* An answer kept from an earlier form says so, as a queue's ready row does: what was true
          at one employer may not be at the next. */}
      {from === 'kept' && (
        <span className={styles['why']}>{`${cameWords({ from, company })}.`}</span>
      )}
      {said !== undefined && <span className={styles['why']}>{said}</span>}
      {!sure && <span className={styles['why']}>{UNSURE}</span>}
    </li>
  );
}
