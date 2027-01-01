import { useState } from 'react';
import { Form } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import type { Basics } from './basics';
import styles from './basics-form.module.css';

/**
 * Their own sheet to type on, where there's no resume to hand (DESIGN.md section 7, "Setup on their
 * own paper"): the name, what they do and their last job, where a resume would have them. What's
 * typed stays through a save that fails.
 */
export function BasicsForm({
  start,
  onKeep,
}: {
  /** What's known already. */
  start: Basics;
  /** Keeps them, and goes on; rejects where they can't be kept. */
  onKeep: (basics: Basics) => Promise<void>;
}) {
  const [basics, setBasics] = useState(start);
  const [saving, setSaving] = useState<'saving' | 'unsaved'>();
  const field = (of: keyof Basics, label: string, autoComplete: string) => (
    <Field
      label={label}
      name={of}
      value={basics[of]}
      maxLength={200}
      autoComplete={autoComplete}
      onChange={(words) => {
        setBasics((was) => ({ ...was, [of]: words }));
      }}
      {...(of === 'name' && {
        isRequired: true,
        autoFocus: true,
        validate: (words: string) =>
          words.trim() === '' ? 'Forms always ask for your name.' : null,
      })}
    />
  );
  const keep = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (saving === 'saving') return;
    setSaving('saving');
    onKeep(basics).then(
      () => {
        setSaving(undefined);
      },
      (error: unknown) => {
        logger.error('Onboarding: the basics typed weren’t kept', error);
        setSaving('unsaved');
      },
    );
  };
  return (
    <Form className={styles['sheet']} data-theme="light" onSubmit={keep} aria-label="The basics">
      {field('name', 'Your name', 'name')}
      {field('headline', 'What you do', 'organization-title')}
      <hr className={styles['rule']} />
      <h2 className={styles['job']}>Your last job</h2>
      {field('title', 'Job title', 'off')}
      {field('company', 'Company', 'organization')}
      <div className={styles['keep']}>
        <Button variant="primary" type="submit" isPending={saving === 'saving'} working="Saving">
          That’s me
        </Button>
        {saving === 'unsaved' && <Failure error={ERRORS.profileUnsaved} step="onboarding" />}
      </div>
    </Form>
  );
}
