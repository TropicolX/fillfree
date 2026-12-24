import { useId, useLayoutEffect, useRef } from 'react';
import type { ProfileTopic } from '../../engine/classify';
import { profileValue } from '../../engine/profile-values';
import type { Profile } from '../../profiles/profile';
import { land } from '../../ui/components/Glide';
import { UNSURE } from '../panel/WhatGoesIn';
import styles from './form-preview.module.css';

/** The fields most application forms start with, each by what it asks and as forms label it. */
const FIELDS: readonly { label: string; topic: ProfileTopic }[] = [
  { label: 'First name', topic: 'first-name' },
  { label: 'Last name', topic: 'last-name' },
  { label: 'Email', topic: 'email' },
  { label: 'Phone', topic: 'phone' },
  { label: 'Location', topic: 'location' },
  { label: 'LinkedIn profile', topic: 'linkedin' },
  { label: 'Current company', topic: 'current-company' },
  { label: 'Current title', topic: 'current-title' },
];

/**
 * The profile as a form gets it (DESIGN 7, "On a form, beside the profile"): the fields most forms
 * start with, each filled as the fill fills it from this profile, by the same code. One fillfree
 * isn't sure of is on the highlighter with the side panel's words; one it has nothing for is an
 * empty box that says so. It says what the rows don't (a name in two parts, the role that's
 * current), so a screen reader reads it too, as each label and its value. As a change is kept, each
 * box it changed shows it (DESIGN 7, "A line opens into its fields").
 */
export function FormPreview({ profile }: { profile: Profile }) {
  const heading = useId();
  const fields = FIELDS.map((field) => ({ ...field, found: profileValue(field.topic, profile) }));
  const sheet = useRef<HTMLDListElement>(null);
  const shown = useRef<{ profileId: string; values: readonly (string | undefined)[] }>(undefined);
  useLayoutEffect(() => {
    const before = shown.current;
    const now = { profileId: profile.id, values: fields.map(({ found }) => found?.value) };
    shown.current = now;
    // Another profile chosen changes them all, and that's no news.
    if (before?.profileId !== now.profileId || sheet.current === null) return;
    // Not where it isn't shown, or where nothing moves: its mark would wait there for later.
    const seen = sheet.current.getClientRects().length > 0;
    if (!seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const boxes = sheet.current.querySelectorAll('[data-box]');
    for (const [index, box] of boxes.entries())
      if (before.values[index] !== now.values[index]) land(box);
  });
  return (
    <section className={styles['preview']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['heading']}>
        On a form
      </h2>
      <p className={styles['line']}>
        The fields most forms start with, as fillfree fills them from this profile.
      </p>
      <dl ref={sheet} className={styles['sheet']}>
        {fields.map(({ label, topic, found }) => (
          <div key={topic} className={styles['field']}>
            <dt className={styles['label']}>{label}</dt>
            <dd className={found === undefined ? styles['empty'] : styles['value']} data-box>
              {found === undefined ? (
                'Not in this profile'
              ) : (
                <span className={found.sure ? undefined : styles['doubt']}>{found.value}</span>
              )}
            </dd>
            {found?.sure === false && <dd className={styles['why']}>{UNSURE}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
