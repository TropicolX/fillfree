import { type ReactNode, type Ref, useContext, useEffect, useId, useRef } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { ERRORS } from '../../errors/errors';
import { ShownAt } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import type { ApplicationRecord } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Skeleton } from '../../ui/components/Skeleton';
import { GlideScope } from '../../ui/components/Glide';
import { shortDay } from '../short-day';
import type { ApplicationChanges } from './application-changes';
import { DOCUMENT_NAMES, historyOf, sentWords } from './application-parts';
import { paragraphs } from './answer-words';
import { Contacts } from './Contacts';
import { FindPeople } from './FindPeople';
import { cameAt, type Card, quietSince } from './board';
import { type CardChanges, type CardsHere, Interviews } from './Interviews';
import { NextSteps } from './NextSteps';
import { Notes } from './Notes';
import type { PostingPeople, SiteLook } from './people-reads';
import type { WritingToThem } from './writing-to-them';
import type { Site } from '../../research/site';
import styles from './application.module.css';

/*
 * An application's page under its head: what's next, first as it's what they come for: an interview
 * coming, its steps showing, then what's left to do; with none coming, what's left to do, or what to
 * do about one gone quiet, then its interviews, where it has any; what the person wrote about it; what it told them
 * when it was sent, for the person to read before an interview; then who they're talking to and
 * what happened to it, beside the rest from 1280px (DESIGN 7, "Use the width").
 */

const NO_INTERVIEWS: readonly KeptInterview[] = [];

/** Its parts, or a skeleton row in each while it's read. */
export function ApplicationParts({
  record,
  of,
  now,
  changes,
  interviews: kept,
  found,
  look,
  writing,
  interviewChanges,
  opened,
  onReject,
  onDelete,
}: {
  record: ApplicationRecord | undefined;
  /** What it's called and who it's for, as its head says. */
  of: Pick<Card, 'title' | 'company'> | undefined;
  now: number;
  changes: ApplicationChanges;
  /** The interviews found in their calendars for it, where they could be read. */
  interviews: readonly KeptInterview[] | 'unread';
  /** What changes an interview's card ("Get ready", "How did it go?"), where its cards offer it. */
  interviewChanges?: CardChanges | undefined;
  /**
   * The part the page was opened at ("?focus=told", from a card's "What you told them" on the
   * Interviews page): it's brought into view, its heading with the keyboard, once it's read.
   */
  opened?: 'told' | undefined;
  /** Who its posting names to reach, and the company's site, for "Find people". */
  found?: PostingPeople | undefined;
  /** Looks for people on the company's site, at the person's press. */
  look?: ((site: Site) => Promise<SiteLook>) | undefined;
  /** Writing to someone on it, from their row. */
  writing?: WritingToThem | undefined;
  /** Moves it to Rejected, as "Move" does. */
  onReject: () => void;
  /** Takes the whole application off the board, with "Undo" after. */
  onDelete?: (() => void) | undefined;
}) {
  const shown = useContext(ShownAt);
  const next = useRef<HTMLHeadingElement>(null);
  const told = useRef<HTMLHeadingElement>(null);
  const toTold = () => {
    told.current?.scrollIntoView({ block: 'start' });
    told.current?.focus();
  };
  const read = record !== undefined;
  // Once, as the record is first read: later reads leave `read` as it was. Each visit's read starts
  // empty, so this comes after the shell's focus on its heading as the page opens.
  useEffect(() => {
    if (opened === 'told' && read) toTold();
  }, [opened, read]);
  const here: CardsHere | undefined =
    interviewChanges === undefined ? undefined : { told: toTold, changes: interviewChanges };
  const interviews = kept === 'unread' ? NO_INTERVIEWS : kept;
  const coming = interviews.some(({ end }) => end > now);
  // Not said to have gone quiet where there may be an interview nobody could read.
  const since =
    record && kept !== 'unread'
      ? quietSince({ stage: record.stage, came: cameAt(record), interviews }, now)
      : undefined;
  const steps = (
    <Part key="steps" title="Next steps" heading={next}>
      {record === undefined ? (
        <Held />
      ) : (
        <NextSteps
          id={record.id}
          steps={record.steps}
          changes={changes}
          now={now}
          coming={coming}
          quiet={
            since === undefined
              ? undefined
              : {
                  since,
                  company: of?.company,
                  contacts: record.contacts,
                  writing,
                  onReject,
                  title: next,
                }
          }
        />
      )}
    </Part>
  );
  const meetings =
    kept === 'unread' ? (
      <Trouble key="interviews" error={ERRORS.interviewsUnread} {...shown} />
    ) : (
      record !== undefined &&
      of !== undefined &&
      interviews.length > 0 && (
        <Part key="interviews" title="Interviews">
          <Interviews
            interviews={interviews}
            of={of}
            contacts={record.contacts}
            now={now}
            here={here}
          />
        </Part>
      )
    );
  return (
    <GlideScope className={styles['parts']} ready={record !== undefined}>
      <div className={styles['partsMain']}>
        {/* By key, so each keeps what's written in it as the order turns. */}
        {coming ? [meetings, steps] : [steps, meetings]}
        <Part title="Notes">
          {(named) =>
            record === undefined ? (
              <Held />
            ) : (
              <Notes id={record.id} notes={record.notes} changes={changes} labelledBy={named} />
            )
          }
        </Part>
        <Part title="What you told them" heading={told}>
          {record === undefined ? <Held /> : <ToldThem record={record} now={now} />}
        </Part>
      </div>
      <div className={styles['partsSide']}>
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
        <Part title="History">
          {record === undefined ? (
            <Held />
          ) : (
            <History record={record} interviews={interviews} now={now} />
          )}
        </Part>
        {record !== undefined && onDelete !== undefined && (
          <div data-glide>
            <Button variant="link" onPress={onDelete}>
              Delete application
            </Button>
          </div>
        )}
      </div>
    </GlideScope>
  );
}

/** A part under its small title, which names what's in it where that needs a name. */
function Part({
  title,
  heading,
  children,
}: {
  title: string;
  /** Its heading, where something brings the part into view, and so takes focus. */
  heading?: Ref<HTMLHeadingElement>;
  children: ReactNode | ((named: string) => ReactNode);
}) {
  const named = useId();
  return (
    <section data-glide className={styles['part']} aria-labelledby={named}>
      <h3
        id={named}
        ref={heading}
        {...(heading !== undefined && { tabIndex: -1 })}
        className={styles['partTitle']}
      >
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
function History({
  record,
  interviews,
  now,
}: {
  record: ApplicationRecord;
  interviews: readonly KeptInterview[];
  now: number;
}) {
  return (
    <ol className={styles['history']}>
      {historyOf(record, interviews).map(({ words, at }, index) => (
        <li key={index}>
          {words} <span className={styles['when']}>{shortDay(at, now)}</span>
        </li>
      ))}
    </ol>
  );
}
