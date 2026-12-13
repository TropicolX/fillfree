import type { KeptInterview } from '../../calendars/kept-interviews';
import type { Contact } from '../../tracker/record';
import { ButtonLink } from '../../ui/components/Button';
import { soonWords, timeWords, webAddress, withWords } from './interview-words';
import styles from './application.module.css';

/*
 * The interviews found in their calendars for an application, on its page (DESIGN 7,
 * "Interviews"): those coming up, soonest first, then those past, the latest first.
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
 * last as it's the card's one thing to press. A place that's a web address is their call's.
 */
function InterviewCard({
  interview: { start, end, title, place, call, people },
  contacts,
  now,
}: {
  interview: KeptInterview;
  contacts: readonly Contact[];
  now: number;
}) {
  const soon = end > now ? soonWords(start, now) : undefined;
  const placeAddress = webAddress(place);
  const join = webAddress(call) ?? placeAddress;
  const where = placeAddress === undefined ? place.trim() : '';
  const who = withWords(people, contacts);
  return (
    <li className={styles['interview']}>
      <p className={styles['interviewWhen']}>
        {soon === undefined ? '' : `${soon} · `}
        {timeWords(start, end, now)}
      </p>
      {title.trim() !== '' && <p className={styles['interviewTitle']}>{title}</p>}
      {where !== '' && <p className={styles['body']}>{where}</p>}
      {who !== '' && <p className={styles['body']}>{who}</p>}
      {join !== undefined && (
        <ButtonLink variant="link" href={join} target="_blank" rel="noreferrer">
          Join the call
        </ButtonLink>
      )}
    </li>
  );
}
