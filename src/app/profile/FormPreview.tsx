import { useId } from 'react';
import type { ProfileTopic } from '../../engine/classify';
import { profileValue } from '../../engine/profile-values';
import type { Profile } from '../../profiles/profile';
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
 * current), so a screen reader reads it too, as each label and its value.
 */
export function FormPreview({ profile }: { profile: Profile }) {
  const heading = useId();
  return (
    <section className={styles['preview']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['heading']}>
        On a form
      </h2>
      <p className={styles['line']}>
        The fields most forms start with, as fillfree fills them from this profile.
      </p>
      <dl className={styles['sheet']}>
        {FIELDS.map(({ label, topic }) => {
          const found = profileValue(topic, profile);
          return (
            <div key={topic} className={styles['field']}>
              <dt className={styles['label']}>{label}</dt>
              {found === undefined ? (
                <dd className={styles['empty']}>Not in this profile</dd>
              ) : (
                <dd className={styles['value']}>
                  <span className={found.sure ? undefined : styles['doubt']}>{found.value}</span>
                </dd>
              )}
              {found?.sure === false && <dd className={styles['why']}>{UNSURE}</dd>}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
