import type { ReactNode, RefObject } from 'react';
import shell from '../shell.module.css';

/**
 * A section of Settings: its name and a line on what it's for, then its controls. Its name takes
 * the keyboard where the section gives it a `heading` to do it with.
 */
export function SettingsSection({
  id,
  title,
  lead,
  leadClass,
  heading,
  children,
}: {
  /** Its heading's id. */
  id: string;
  title: string;
  lead?: ReactNode;
  /** Added to the line's own, for one that runs longer than most. */
  leadClass?: string | undefined;
  heading?: RefObject<HTMLHeadingElement | null>;
  children?: ReactNode;
}) {
  return (
    <section data-glide className={shell['section']} aria-labelledby={id}>
      <h2
        id={id}
        className={shell['sectionTitle']}
        {...(heading === undefined ? {} : { ref: heading, tabIndex: -1 })}
      >
        {title}
      </h2>
      {lead !== undefined && (
        <p className={[shell['sectionText'], leadClass].filter(Boolean).join(' ')}>{lead}</p>
      )}
      <div className={shell['sectionControls']}>{children}</div>
    </section>
  );
}
