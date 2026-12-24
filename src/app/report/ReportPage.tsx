import { useId, useMemo, useState } from 'react';
import {
  aboutFrom,
  emailLink,
  issueLink,
  NOTE_MOST,
  reportText,
  reportTitle,
  type Report,
} from '../../report/report';
import { ButtonLink } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { useThingTitle } from '../PageHead';
import { settingsAt, useQuery } from '../router';
import { ThingHead, ThingPage } from '../ThingHead';
import styles from './report-page.module.css';
import { figure } from '../../lib/written-in';

/** From here on, the note's help counts its characters. */
const COUNTED_FROM = 900;

/** An emoji counts as one character, as the report counts them. */
const lengthOf = (note: string) => Array.from(note).length;

/** The note as typed, never past the most a report keeps. */
const capped = (note: string) => Array.from(note).slice(0, NOTE_MOST).join('');

/**
 * Report a problem (DESIGN.md section 7, SPEC 4.15): the report as it will be sent, from what the
 * address says of the error and what the person adds, and the two ways they send it themselves.
 * fillfree makes no request: each way is a link the person's browser opens. From 1280px the
 * report is a sheet beside the note, changing beside the words that change it. One of Settings'
 * parts, on a thing's head (DESIGN 7, "A thing's head"): no number, its sentence under its title,
 * and its ways with the form, as what goes is what's typed there.
 */
export function ReportPage({
  version,
  browser,
}: {
  version: string;
  /** This browser and its system ("Chrome 150 on macOS"), where the user agent names them. */
  browser: string | undefined;
}) {
  const query = useQuery();
  const about = useMemo(() => aboutFrom(new URLSearchParams(query)), [query]);
  const [note, setNote] = useState('');
  const goes = useId();
  const named = useId();
  const titled = useThingTitle();
  const report: Report = {
    ...about,
    version,
    ...(browser === undefined ? {} : { browser }),
    note,
  };
  const length = lengthOf(note);
  const help =
    length < COUNTED_FROM
      ? 'Leave out anything private.'
      : `Leave out anything private. ${figure(length)} of ${figure(NOTE_MOST)} characters.`;

  return (
    <ThingPage
      page="Settings"
      named={named}
      head={
        <ThingHead
          back={{ href: settingsAt('look'), words: 'Back to Settings' }}
          title="Report a problem"
          titleId={named}
          titleRef={titled}
          facts={
            <p>
              You see the whole report before it goes, and you send it yourself. fillfree sends
              nothing.
            </p>
          }
        />
      }
    >
      <div className={styles['report']}>
        <div className={styles['note']}>
          <Field
            label="Anything to add? (optional)"
            multiline
            value={note}
            onChange={(typed) => {
              setNote(capped(typed));
            }}
            help={help}
          />
        </div>
        <section className={styles['goes']} aria-labelledby={goes}>
          <h3 id={goes} className={styles['title']}>
            What goes
          </h3>
          <div className={styles['sheet']}>
            <h4 className={styles['subject']}>{reportTitle(report)}</h4>
            <p className={styles['preview']}>{reportText(report)}</p>
            {/* Where their note will go, till there's one: the box and the report are one thing. */}
            {note.trim() === '' && (
              <span className={styles['soon']}>What you add shows here as you type.</span>
            )}
          </div>
        </section>
        <div className={styles['send']}>
          <div className={styles['ways']}>
            <ButtonLink variant="primary" href={emailLink(report)}>
              Email it
            </ButtonLink>
            <ButtonLink variant="link" href={issueLink(report)} target="_blank" rel="noreferrer">
              Open a GitHub issue
            </ButtonLink>
          </div>
          <p className={styles['caption']}>
            Email opens your own email app, to hello@fillfree.app. A GitHub issue is public, and
            needs a GitHub account.
          </p>
        </div>
      </div>
    </ThingPage>
  );
}
