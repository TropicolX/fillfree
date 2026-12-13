import { type ReactNode, useId } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import type { ApplicationRecord } from '../../tracker/record';
import { Skeleton } from '../../ui/components/Skeleton';
import { shortDay } from '../short-day';
import type { ApplicationChanges } from './application-changes';
import { DOCUMENT_NAMES, historyOf, sentWords } from './application-parts';
import { paragraphs } from './answer-words';
import { Contacts } from './Contacts';
import { FindPeople } from './FindPeople';
import { Interviews } from './Interviews';
import { NextSteps } from './NextSteps';
import { Notes } from './Notes';
import type { PostingPeople, SiteLook } from './people-reads';
import type { WritingToThem } from './writing-to-them';
import type { Site } from '../../research/site';
import styles from './application.module.css';

/*
 * An application's page under its head: what's left to do, first as it's what they come for; its
 * interviews, where their calendars have any; what the person wrote about it; who they're talking to; what it told them when it was sent, for the
 * person to read before an interview; and what happened to it.
 */

/** Its parts, or a skeleton row in each while it's read. */
export function ApplicationParts({
  record,
  now,
  changes,
  interviews,
  found,
  look,
  writing,
}: {
  record: ApplicationRecord | undefined;
  now: number;
  changes: ApplicationChanges;
  /** The interviews found in their calendars for it. */
  interviews: readonly KeptInterview[];
  /** Who its posting names to reach, and the company's site, for "Find people". */
  found?: PostingPeople | undefined;
  /** Looks for people on the company's site, at the person's press. */
  look?: ((site: Site) => Promise<SiteLook>) | undefined;
  /** Writing to someone on it, from their row. */
  writing?: WritingToThem | undefined;
}) {
  return (
    <div className={styles['parts']}>
      <Part title="Next steps">
        {record === undefined ? (
          <Held />
        ) : (
          <NextSteps id={record.id} steps={record.steps} changes={changes} now={now} />
        )}
      </Part>
      {record !== undefined && interviews.length > 0 && (
        <Part title="Interviews">
          <Interviews interviews={interviews} contacts={record.contacts} now={now} />
        </Part>
      )}
      <Part title="Notes">
        {(named) =>
          record === undefined ? (
            <Held />
          ) : (
            <Notes id={record.id} notes={record.notes} changes={changes} labelledBy={named} />
          )
        }
      </Part>
      <Part title="Contacts">
        {record === undefined ? (
          <Held />
        ) : (
          <>
            <Contacts
              id={record.id}
              contacts={record.contacts}
              changes={changes}
              writing={writing}
            />
            <FindPeople
              id={record.id}
              company={record.company}
              contacts={record.contacts}
              found={found?.people ?? []}
              site={found?.site}
              look={look}
              changes={changes}
            />
          </>
        )}
      </Part>
      <Part title="What you told them">
        {record === undefined ? <Held /> : <ToldThem record={record} now={now} />}
      </Part>
      <Part title="History">
        {record === undefined ? <Held /> : <History record={record} now={now} />}
      </Part>
    </div>
  );
}

/** A part under its small title, which names what's in it where that needs a name. */
function Part({
  title,
  children,
}: {
  title: string;
  children: ReactNode | ((named: string) => ReactNode);
}) {
  const named = useId();
  return (
    <section className={styles['part']} aria-labelledby={named}>
      <h3 id={named} className={styles['partTitle']}>
        {title}
      </h3>
      {typeof children === 'function' ? children(named) : children}
    </section>
  );
}

/** A part's row while the application is read. */
function Held() {
  return (
    <div aria-hidden="true">
      <Skeleton type="body" width="long" />
    </div>
  );
}

/** Who sent it and when, what went with it, and each answer as it was sent. */
function ToldThem({ record, now }: { record: ApplicationRecord; now: number }) {
  const sent = sentWords(record, now);
  if (sent === undefined) {
    return (
      <p className={styles['none']}>Not sent yet. Once it is, what it told them shows here.</p>
    );
  }
  return (
    <>
      <div className={styles['went']}>
        <p className={styles['body']}>{sent}</p>
        {record.documents.map(({ kind, name }, index) => (
          <p key={index} className={styles['body']}>
            {DOCUMENT_NAMES[kind]}: {name}
          </p>
        ))}
      </div>
      {record.answers.length === 0 ? (
        <p className={styles['none']}>No answers were kept with it.</p>
      ) : (
        <dl className={styles['answers']}>
          {record.answers.map(({ question, answer }, index) => (
            <div key={index} className={styles['answer']}>
              <dt className={styles['question']}>{question}</dt>
              <dd className={styles['said']}>
                {paragraphs(answer).map((words, line) => (
                  <p key={line} className={styles['paragraph']}>
                    {words}
                  </p>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

/** What happened to it, the latest first, each with its day. */
function History({ record, now }: { record: ApplicationRecord; now: number }) {
  return (
    <ol className={styles['history']}>
      {historyOf(record).map(({ words, at }, index) => (
        <li key={index}>
          {words} <span className={styles['when']}>{shortDay(at, now)}</span>
        </li>
      ))}
    </ol>
  );
}
