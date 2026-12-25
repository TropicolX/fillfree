import { type ReactNode, useId, useState } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import type { Contact } from '../../tracker/record';
import { Highlighter } from '../../ui/components/Brand';
import { Button, ButtonLink } from '../../ui/components/Button';
import { hrefOf } from '../router';
import type { Card } from './board';
import { applicationWords } from './due-steps';
import { readySteps, readyWords } from './get-ready';
import { type Checklist, GetReady, type Ready, readyFor } from './GetReady';
import { type AfterIt, HowItWent } from './HowItWent';
import {
  callAddress,
  isNext,
  soonWords,
  timeWords,
  titleAdds,
  webAddress,
  withWords,
} from './interview-words';
import { useReadyOpen } from './use-ready-open';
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

/** What changes an interview's card: its "Get ready", how it went and what to remember. */
export type CardChanges = Checklist & AfterIt;

/**
 * On an application's page, what its cards' "Get ready" and "How did it go?" need: bringing its
 * "What you told them" into view, and what changes a card.
 */
export interface CardsHere {
  told: () => void;
  changes: CardChanges;
}

export function Interviews({
  interviews,
  of,
  contacts,
  now,
  here,
}: {
  interviews: readonly KeptInterview[];
  /** The application, as its page's head names it. */
  of: Pick<Card, 'title' | 'company'>;
  /** The application's contacts, who name the people in each. */
  contacts: readonly Contact[];
  now: number;
  /** Where its cards offer "Get ready" and "How did it go?". */
  here?: CardsHere | undefined;
}) {
  const shown = shownOrder(interviews, now);
  // The first is the next one, where one's coming; one that's over has no steps to open.
  const { readyOpen, readyChange } = useReadyOpen(shown[0]);
  return (
    <ul className={styles['interviews']}>
      {shown.map((interview) => (
        <InterviewCard
          key={interview.uid}
          interview={interview}
          of={of}
          contacts={contacts}
          now={now}
          {...(here !== undefined && {
            ready: readyFor(interview, here.told, here.changes),
            afterIt: here.changes,
          })}
          readyOpen={readyOpen.get(interview.uid) === true}
          onReadyOpen={(open) => {
            readyChange(interview.uid, open);
          }}
        />
      ))}
    </ul>
  );
}

/**
 * When, how soon and the event's own title, but where it says nothing its application's name
 * doesn't; where it is and who's in it; then the call to join,
 * last as it's the card's one thing to press, until it's over, with "Get ready" after it, opening
 * its steps under the card; once it's over, "How did it go?" in their place. A place that's a web
 * address is their call's.
 */
export function InterviewCard({
  interview,
  contacts,
  now,
  application,
  of = application,
  choice,
  more,
  ready,
  afterIt,
  readyOpen,
  onReadyOpen,
}: {
  interview: KeptInterview;
  contacts: readonly Contact[];
  now: number;
  /** The application it's on, named under when it is, as a link to its page, off that page. */
  application?: Pick<Card, 'id' | 'title' | 'company'>;
  /** The application its card or page has named already, for the event's title to add to. */
  of?: Pick<Card, 'title' | 'company'> | undefined;
  /** The application to put it on ("Which application?"), above "Join the call". */
  choice?: ReactNode;
  /**
   * What else it offers, after "Join the call" and in a row with it: "Not an interview" or
   * "Change application".
   */
  more?: ReactNode;
  /** "Get ready", where it's on an application; shown until it's over. */
  ready?: Ready;
  /** What keeps "How did it go?", where it's on an application; shown once it's over. */
  afterIt?: AfterIt;
  /**
   * Whether its "Get ready" is open, where the page opens it too (the Interviews head's "Get ready
   * for it"); else the card keeps it, closed each visit.
   */
  readyOpen?: boolean;
  /**
   * Its "Get ready" opened or closed from its own toggle, or started on while it's open, where
   * `readyOpen` is the page's.
   */
  onReadyOpen?: (open: boolean) => void;
}) {
  const { uid, start, end, title, place, call, people } = interview;
  const [ownOpen, setOwnOpen] = useState(false);
  const open = readyOpen ?? ownOpen;
  const setOpen = onReadyOpen ?? setOwnOpen;
  const steps = useId();
  const when = useId();
  const over = end <= now;
  const soon = over ? undefined : soonWords(start, now);
  const placeAddress = webAddress(place);
  const join = over ? undefined : callAddress({ call, place });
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
      <p id={when} className={styles['interviewWhen']}>
        {soon !== undefined && <Soon words={soon} next={isNext(start, now)} />}
        {timeWords(start, end, now)}
      </p>
      {application !== undefined && (
        <a className={styles['interviewApplication']} href={hrefOf('applications', application.id)}>
          <span data-words>{applicationWords(application)}</span>
        </a>
      )}
      {title.trim() !== '' && (of === undefined || titleAdds(title, of)) && (
        <p className={styles['interviewTitle']}>{title}</p>
      )}
      {where !== '' && <p className={styles['body']}>{where}</p>}
      {who !== '' && <p className={styles['body']}>{who}</p>}
      {over && afterIt !== undefined && (
        <HowItWent interview={interview} changes={afterIt} describedBy={when} />
      )}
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
      {open && readying !== undefined && (
        <GetReady
          id={steps}
          steps={given}
          ready={readying}
          onWork={() => {
            setOpen(true);
          }}
        />
      )}
    </li>
  );
}

/**
 * How soon, before the day (DESIGN 7, "The Interviews head", step (b)): "Today" and "Tomorrow" on
 * the highlighter, as yellow is the next thing to do, and "In 3 days" in the muted small type.
 */
function Soon({ words, next }: { words: string; next: boolean }) {
  return (
    <>
      <span className={next ? styles['soonNext'] : styles['soon']}>
        {next ? <Highlighter size="label">{words}</Highlighter> : words}
      </span>{' '}
    </>
  );
}
