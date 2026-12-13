import type { ReactNode } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import type { Contact } from '../../tracker/record';
import { ButtonLink } from '../../ui/components/Button';
import { hrefOf } from '../router';
import type { Card } from './board';
import { applicationWords } from './due-steps';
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

export function Interviews({
  interviews,
  contacts,
  now,
}: {
  interviews: readonly KeptInterview[];
  /** The application's contacts, who name the people in each. */
  contacts: readonly Contact[];
  now: number;
}) {
  return (
    <ul className={styles['interviews']}>
      {shownOrder(interviews, now).map((interview) => (
        <InterviewCard key={interview.uid} interview={interview} contacts={contacts} now={now} />
      ))}
    </ul>
  );
}

/**
 * When, how soon and the event's own title; where it is and who's in it; then the call to join,
 * last as it's the card's one thing to press, until it's over. A place that's a web address is
 * their call's.
 */
export function InterviewCard({
  interview: { uid, start, end, title, place, call, people },
  contacts,
  now,
  application,
  choice,
  more,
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
}) {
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
      {more === undefined ? (
        joining
      ) : (
        <div className={styles['interviewActions']}>
          {joining}
          {more}
        </div>
      )}
    </li>
  );
}
