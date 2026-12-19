import { useId } from 'react';
import { cameWords } from '../applications/answer-words';
import type { Proposed as Row } from './proposed';
import styles from './application.module.css';

/**
 * A value as a person reads it: a date written as one ("2027-03-01") in words, as their browser's
 * language writes one ("1 March 2027", "March 1, 2027"), held together on one line; anything
 * else as it is. The page shows a date its own way.
 */
function readable(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const at = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' })
    .format(at)
    .replace(/\s/g, '\u00a0');
}

/**
 * What a run will put in, before the person says "Fill it" (SPEC 4.7: "shows the proposed
 * values, and fills them only after the user confirms"): a row a field, its question whole in the
 * form's words over what goes in. What fillfree isn't sure of is on the highlighter, as on
 * "check your profile", with a line saying so; an answer kept from an earlier form has a line
 * saying that. "Fill it" under it is the yes.
 */
export function WhatGoesIn({ rows }: { rows: readonly Row[] }) {
  const heading = useId();
  if (rows.length === 0) return null;
  return (
    <section className={styles['left']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['leftTitle']}>
        What goes in
      </h2>
      <ul className={styles['leftList']}>
        {rows.map(({ id, asked, value, sure, from, company, said }) => (
          <li key={id} className={styles['leftItem']}>
            {/* The question whole, as "Still to do on the page" shows it: on a row it's the
                label, and a cut can drop what the answer means. */}
            <span className={styles['why']}>{asked}</span>
            <span className={styles['question']}>
              <span className={sure ? undefined : styles['doubt']}>{readable(value)}</span>
            </span>
            {/* An answer kept from an earlier form says so, as a queue's ready row does: what
                was true at one employer may not be at the next. */}
            {from === 'kept' && (
              <span className={styles['why']}>{`${cameWords({ from, company })}.`}</span>
            )}
            {said !== undefined && <span className={styles['why']}>{said}</span>}
            {!sure && (
              <span className={styles['why']}>
                fillfree isn’t sure of this. Check it once it’s in.
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
