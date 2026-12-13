import { type ReactNode, useId, useState } from 'react';
import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import type { Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { hrefOf } from '../router';
import type { Card } from './board';
import { applicationWords } from './due-steps';
import { readySteps, readyWords } from './get-ready';
import { GetReady, type Ready } from './GetReady';
import { soonWords, timeWords, webAddress, withWords } from './interview-words';
import styles from './application.module.css';

/*
 * The interviews found in their calendars for an application, on its page (DESIGN 7,
 * "Interviews"): those coming up, soonest first, then those past, the latest first. The
 * Interviews page shows the same cards, each naming its application.
 */

/** In the order they're shown: coming up, soonest first, then past, the latest first. */
export function shownOrder(
  interviews: readonly KeptInterview[],
  now: number,
): readonly KeptInterview[] {
  const coming = interviews.filter(({ end }) => end > now).sort((a, b) => a.start - b.start);
  const past = interviews.filter(({ end }) => end <= now).sort((a, b) => b.start - a.start);
  return [...coming, ...past];
}

/** What changes an interview's "Get ready": a tick, and a step of their own added. */
export type Checklist = Pick<KeptInterviews, 'tick' | 'addStep'>;

/**
 * "Get ready" on an application's page: bringing its "What you told them" into view, ticks, and
 * steps of their own.
 */
export interface ReadyHere {
  told: () => void;
  tick: (uid: string, step: string, on: boolean) => Promise<unknown>;
  add: (uid: string, words: string) => Promise<string | undefined>;
}

export function Interviews({
  interviews,
  contacts,
  now,
  ready,
}: {
  interviews: readonly KeptInterview[];
  /** The application's contacts, who name the people in each. */
  contacts: readonly Contact[];
  now: number;
  /** Where its cards offer "Get ready". */
  ready?: ReadyHere | undefined;
}) {
  return (
    <ul className={styles['interviews']}>
      {shownOrder(interviews, now).map((interview) => (
        <InterviewCard
          key={interview.uid}
          interview={interview}
          contacts={contacts}
          now={now}
          {...(ready !== undefined && {
            ready: {
              ticked: interview.ready ?? [],
              own: interview.own ?? [],
              told: ready.told,
              onTick: (step, on) => ready.tick(interview.uid, step, on),
              onAdd: (words) => ready.add(interview.uid, words),
            },
          })}
        />
      ))}
    </ul>
  );
}

/**
 * When, how soon and the event's own title; where it is and who's in it; then the call to join,
 * last as it's the card's one thing to press, until it's over, with "Get ready" after it, opening
 * its steps under the card. A place that's a web address is their call's.
 */
export function InterviewCard({
  interview: { uid, start, end, title, place, call, people },
  contacts,
  now,
  application,
  choice,
  more,
  ready,
}: {
  interview: KeptInterview;
  contacts: readonly Contact[];
  now: number;
  /** The application it's on, named under when it is, as a link to its page, off that page. */
  application?: Pick<Card, 'id' | 'title' | 'company'>;
  /** The application to put it on ("Which application?"), above "Join the call". */
  choice?: ReactNode;
  /**
   * What else it offers, after "Join the call" and in a row with it: "Not an interview" or
   * "Change application".
   */
  more?: ReactNode;
  /** "Get ready", where it's on an application; shown until it's over. */
  ready?: Ready;
}) {
  const [open, setOpen] = useState(false);
  const steps = useId();
  const over = end <= now;
  const soon = over ? undefined : soonWords(start, now);
  const placeAddress = webAddress(place);
  const join = over ? undefined : (webAddress(call) ?? placeAddress);
  const where = placeAddress === undefined ? place.trim() : '';
  const who = withWords(people, contacts);
  const joining = join !== undefined && (
    <ButtonLink variant="link" href={join} target="_blank" rel="noreferrer">
      Join the call
    </ButtonLink>
  );
  const readying = over ? undefined : ready;
  const given = readySteps(join !== undefined);
  const toggle = readying !== undefined && (
    <Button
      variant="link"
      aria-expanded={open}
      {...(open && { 'aria-controls': steps })}
      onPress={() => {
        setOpen(!open);
      }}
    >
      {readyWords([...given, ...readying.own], readying.ticked)}
    </Button>
  );
  return (
    <li className={styles['interview']} data-interview={uid}>
      <p className={styles['interviewWhen']}>
        {soon === undefined ? '' : `${soon} · `}
        {timeWords(start, end, now)}
      </p>
      {application !== undefined && (
        <a className={styles['interviewApplication']} href={hrefOf('applications', application.id)}>
          {applicationWords(application)}
        </a>
      )}
      {title.trim() !== '' && <p className={styles['interviewTitle']}>{title}</p>}
      {where !== '' && <p className={styles['body']}>{where}</p>}
      {who !== '' && <p className={styles['body']}>{who}</p>}
      {choice}
      {more === undefined && toggle === false ? (
        joining
      ) : (
        <div className={styles['interviewActions']}>
          {joining}
          {toggle}
          {more}
        </div>
      )}
      {open && readying !== undefined && <GetReady id={steps} steps={given} ready={readying} />}
    </li>
  );
}
