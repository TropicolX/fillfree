import { useEffect, useId, useRef, useState } from 'react';
import type { ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { SiteName } from '../../report/report';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { useLongWait } from '../../ui/components/long-wait';
import { Select } from '../../ui/components/Select';
import { EmptyState } from '../../ui/components/States';
import tap from '../../ui/components/tap-card.module.css';
import styles from './add-person.module.css';
import { isContactOn, type AddingPeople, type PersonToAdd, type ToAddTo } from './adding-people';
import { KeptTick, OpenIt } from './JobSaved';
import { useExplained, type LinkedInUse } from './linkedin-use';
import saving from './saving.module.css';

const ASK =
  'Their name and headline are read only when you press, and kept on the application you pick.';
const NONE = 'Save a job, and you can add the people you find here to it.';

type Card = PersonToAdd & {
  to: ToAddTo[];
  chosen: ToAddTo;
  adding?: true;
  failed?: ErrorEntry;
};

type Step =
  | { is: 'offered'; failed?: ErrorEntry; back?: true }
  | { is: 'reading' }
  | ({ is: 'card' } & Card)
  | { is: 'added'; them: PersonToAdd; to: ToAddTo };

/**
 * On someone's LinkedIn page, the panel's LinkedIn state offers to add them to an application
 * (SPEC 4.10), and the page is read only at that press (SPEC 2.4). The card that comes in its
 * place shows who the page is of, the application to add them to, one at the company they work at
 * now chosen, else the most recently changed, and "Add them", or says they're a contact there
 * already. Added, its heading says so, and "Done" puts the state back. With no application yet, nothing is offered.
 */
export function AddPerson({
  tabId,
  people,
  site,
  linkedIn,
}: {
  tabId: number;
  people: AddingPeople;
  /** The site the page is on, as a report names it. */
  site: SiteName;
  /** Whether they've added someone before, after which the state doesn't explain itself. */
  linkedIn?: LinkedInUse | undefined;
}) {
  const explained = useExplained(linkedIn, 'person');
  // Whether there's an application to add them to: offered from the start, the press asking
  // again, so a failed look never hides it.
  const [any, setAny] = useState(true);
  const [step, setStep] = useState<Step>({ is: 'offered' });
  useEffect(() => {
    let live = true;
    people.any().then(
      (is) => {
        if (live) setAny(is);
      },
      (error: unknown) => {
        logger.warn('Panel: whether there’s an application to add someone to wasn’t read', error);
      },
    );
    return () => {
      live = false;
    };
  }, [people]);

  const reading = step.is === 'reading';
  const longRead = useLongWait(reading);
  const press = () => {
    setStep({ is: 'reading' });
    void people.open(tabId).then((opened) => {
      if (opened.is === 'failed') setStep({ is: 'offered', failed: opened.error });
      else if (opened.is === 'none') {
        setAny(false);
        setStep({ is: 'offered', back: true });
      } else {
        const { person, address, to, chosen } = opened;
        setStep({ is: 'card', person, address, to, chosen });
      }
    });
  };

  const add = (card: Card) => {
    const { failed: _, ...now } = card;
    setStep({ is: 'card', ...now, adding: true });
    void people.add(card.chosen, { person: card.person, address: card.address }).then((added) => {
      if (added.is === 'added') {
        explained.used();
        setStep({ is: 'added', them: card, to: card.chosen });
        return;
      }
      // Gone, the application leaves the list, and the next is chosen.
      const to = added.gone ? card.to.filter((each) => each !== card.chosen) : card.to;
      const [first] = to;
      if (first === undefined) {
        setAny(false);
        setStep({ is: 'offered', back: true });
        return;
      }
      const chosen = to.includes(card.chosen) ? card.chosen : first;
      setStep({ is: 'card', ...now, to, chosen, failed: added.error });
    });
  };

  const back = () => {
    setStep({ is: 'offered', back: true });
  };

  if (step.is === 'card') {
    return (
      <PersonCard
        card={step}
        site={site}
        onChoose={(chosen) => {
          const { failed: _, ...card } = step;
          setStep({ ...card, chosen });
        }}
        onAdd={() => {
          add(step);
        }}
        onCancel={back}
      />
    );
  }
  if (step.is === 'added') return <PersonAdded them={step.them} to={step.to} onDone={back} />;
  // Until it's known whether they've added someone, nothing: the sentence would show and then go.
  if (explained.explain === undefined) return null;
  return (
    <EmptyState
      title={
        <>
          add them as a <Highlighter size="title">contact.</Highlighter>
        </>
      }
      {...(any
        ? {
            action: {
              label: longRead ? 'Reading…' : 'Add to an application',
              onPress: press,
              pending: reading,
            },
          }
        : {})}
      after={
        step.is === 'offered' &&
        step.failed !== undefined && (
          <Failure
            error={step.failed}
            className={saving['unsaved']}
            step="applications"
            site={site}
          />
        )
      }
      focus={step.is === 'offered' && step.back === true}
    >
      {/* With nothing to add them to, it says why, however often they've been here. */}
      {any ? (explained.explain ? ASK : undefined) : NONE}
    </EmptyState>
  );
}

/** Who they are, as their page shows them: the name, and their headline under it. */
function Person({ person }: PersonToAdd) {
  return (
    <div className={styles['person']}>
      <p className={styles['name']}>{person.name}</p>
      {person.headline !== undefined && <p className={styles['headline']}>{person.headline}</p>}
    </div>
  );
}

/** The heading that names the card, focused as it comes, so it's read out. */
function Heading({ id }: { id: string }) {
  const line = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    line.current?.focus();
  }, []);
  return (
    <h2 id={id} ref={line} tabIndex={-1} className={styles['heading']}>
      Add to an application
    </h2>
  );
}

function PersonCard({
  card,
  site,
  onChoose,
  onAdd,
  onCancel,
}: {
  card: Card;
  site: SiteName;
  onChoose: (to: ToAddTo) => void;
  onAdd: () => void;
  onCancel: () => void;
}) {
  const heading = useId();
  const { chosen, to, person, address, adding = false, failed } = card;
  const already = isContactOn(chosen, address);
  const longAdd = useLongWait(adding);
  return (
    <section className={styles['card']} aria-labelledby={heading} data-depth={1}>
      <Heading id={heading} />
      <Person person={person} address={address} />
      <Select
        label="Application"
        options={to.map(({ id, named }) => ({ id, label: named }))}
        value={chosen.id}
        isDisabled={adding}
        onChange={(id) => {
          const next = to.find((each) => each.id === id);
          if (next !== undefined) onChoose(next);
        }}
      />
      {already && (
        <p role="status" className={styles['already']}>
          {person.name} is a contact on {chosen.named}.
        </p>
      )}
      <div className={styles['ways']}>
        {already ? (
          <OpenIt id={chosen.id} variant="secondary" />
        ) : (
          <Button variant="primary" isPending={adding} onPress={onAdd}>
            {longAdd ? 'Adding…' : 'Add them'}
          </Button>
        )}
        <Button variant="link" isDisabled={adding} onPress={onCancel}>
          Cancel
        </Button>
      </div>
      {failed !== undefined && (
        <Failure error={failed} className={saving['unsaved']} step="applications" site={site} />
      )}
    </section>
  );
}

/**
 * Added: the heading says it's done, as a story kept does; the line says where, in the words a
 * contact there already has, and takes focus; then the way to it, and "Done".
 */
function PersonAdded({ them, to, onDone }: { them: PersonToAdd; to: ToAddTo; onDone: () => void }) {
  const heading = useId();
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    said.current?.focus();
  }, []);
  return (
    <section className={styles['card']} aria-labelledby={heading} data-depth={2}>
      <h2 id={heading} className={styles['heading']}>
        Added to an application
      </h2>
      <Person {...them} />
      <p role="status" ref={said} tabIndex={-1} className={tap['saved']}>
        <KeptTick />
        {them.person.name} is a contact on {to.named}.
      </p>
      <div className={styles['ways']}>
        <Button variant="secondary" onPress={onDone}>
          Done
        </Button>
        <OpenIt id={to.id} />
      </div>
    </section>
  );
}
