import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import type { PersonOnPage } from '../../page/person/linkedin-person';
import type { SiteName } from '../../report/report';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { useLongWait } from '../../ui/components/long-wait';
import { Select } from '../../ui/components/Select';
import { EmptyState } from '../../ui/components/States';
import tap from '../../ui/components/tap-card.module.css';
import styles from './add-person.module.css';
import {
  besideView,
  type AddingPeople,
  type Beside,
  type KnownOn,
  type PersonToAdd,
  type ToAddTo,
} from './adding-people';
import { KeptTick, OpenIt } from './JobSaved';
import { useExplained, type LinkedInUse } from './linkedin-use';
import saving from './saving.module.css';

const READ = 'Their name and headline are read only when you press, and kept on';
const ASK = `${READ} the application you pick.`;
const NONE = 'Save a job, and you can add the people you find here to it.';

/** The longest first name the highlighter sweeps in behind: one swept is held on one line. */
const MOST_SWEPT = 14;

/** Picking which application, with two or more. */
interface Pick extends PersonToAdd {
  to: readonly ToAddTo[];
  chosen: ToAddTo;
}

/** Someone just added: `pick` is the one they were added from, none where there was only one. */
interface JustAdded {
  person: PersonOnPage;
  to: ToAddTo;
  contactId: string;
  pick?: Pick;
}

/** What a press before it left the first state to say, and whether it takes the focus back. */
interface Said {
  failed?: ErrorEntry;
  back?: true;
}

type Step =
  | ({ is: 'offered' } & Said)
  /** `to` as the offer had it: once they're kept, the applications are read again without it. */
  | { is: 'pressed'; to: Beside['to'] | undefined }
  | ({ is: 'picking'; adding?: boolean; failed?: ErrorEntry } & Pick)
  /** `off` once Undo has taken them off, till the applications are read without them. */
  | ({ is: 'added'; off?: true } & JustAdded);

/** How far in each step is, so one comes in from the right and goes back to the left. */
const DEPTH = { picking: 1, added: 2 } as const;

/** What the head card shows in a state. */
type Shows = ComponentProps<typeof EmptyState>;

/**
 * On someone's LinkedIn page, the panel's head card adds them to an application (SPEC 4.10), and
 * is theirs from the press on (DESIGN 7, "The card stays, and becomes theirs"): one card, whatever
 * it shows. The page is read only at that press (SPEC 2.4): with one application to add them to it
 * adds them there, with more it asks which, one at the company they work at now chosen, else the
 * most recently changed. Someone who's a contact already is known from the page's address alone.
 * With no application yet, nothing is offered.
 */
export function AddPerson({
  tabId,
  address,
  people,
  site,
  linkedIn,
}: {
  tabId: number;
  /** Their page's own address. */
  address: string;
  people: AddingPeople;
  /** The site the page is on, as a report names it. */
  site: SiteName;
  /** Whether they've added someone before, after which the state doesn't explain itself. */
  linkedIn?: LinkedInUse | undefined;
}) {
  const explained = useExplained(linkedIn, 'person');
  const view = useMemo(() => besideView(people, address), [people, address]);
  const beside = useSyncExternalStore(view.subscribe, view.value);
  const [step, setStep] = useState<Step>({ is: 'offered' });
  const long = useLongWait(step.is === 'pressed');
  // Until it's known whether they're a contact, and whether the state explains itself, nothing: it
  // would show and then go.
  if (beside === undefined || explained.explain === undefined) return null;
  // Applications that can't be read are asked again by the press, which says so if it can't either.
  const { on, to } = beside === 'unread' ? { on: undefined, to: undefined } : beside;
  if (step.is === 'added' && step.off === true && on?.contactId !== step.contactId) {
    setStep(
      step.pick === undefined ? { is: 'offered', back: true } : { is: 'picking', ...step.pick },
    );
  }

  /** Adds them, from the pick or straight from the offer. */
  const add = async ({ person, address }: PersonToAdd, chosen: ToAddTo, pick?: Pick) => {
    const added = await people.add(chosen, { person, address });
    if (added.is === 'added') {
      explained.used();
      const { contactId } = added;
      setStep({ is: 'added', person, to: chosen, contactId, ...(pick && { pick }) });
      return;
    }
    // Gone, the application leaves the pick, and the next is chosen.
    const left = pick?.to.filter((each) => !added.gone || each !== chosen) ?? [];
    const [first] = left;
    if (pick === undefined || first === undefined) {
      setStep({ is: 'offered', back: true, failed: added.error });
    } else {
      const next = left.includes(chosen) ? chosen : first;
      setStep({ is: 'picking', ...pick, to: left, chosen: next, failed: added.error });
    }
  };

  const picking = ({
    adding = false,
    failed,
    ...pick
  }: Extract<Step, { is: 'picking' }>): Shows => ({
    title: pick.person.name,
    children: pick.person.headline,
    focus: 'picking',
    after: (
      <>
        <PickOne
          pick={pick}
          adding={adding}
          onChoose={(chosen) => {
            setStep({ ...pick, is: 'picking', chosen });
          }}
          onAdd={() => {
            setStep({ ...pick, is: 'picking', adding: true });
            void add(pick, pick.chosen, pick);
          }}
          onCancel={() => {
            setStep({ is: 'offered', back: true });
          }}
        />
        {failed !== undefined && <Failed error={failed} site={site} />}
      </>
    ),
  });

  const justAdded = ({ person, to: { id, named, contacts }, contactId }: JustAdded): Shows => ({
    title: <Named key="added" name={person.name} now />,
    children: person.headline,
    after: (
      <Added
        key="added"
        id={id}
        site={site}
        undo={async () => {
          const off = await people.takeOff(id, contactId);
          if (off) setStep((was) => (was.is === 'added' ? { ...was, off: true } : was));
          return off;
        }}
      >
        Added. That’s {contacts === 0 ? 'your first contact' : `${String(contacts + 1)} contacts`}{' '}
        on {named}.
      </Added>
    ),
  });

  // Back from the pick, or from an add to another that failed, the name takes the focus.
  const known = ({ person, id, named }: KnownOn, { failed, back }: Said): Shows => {
    const [chosen] = to ?? [];
    return {
      focus: back === true && 'known',
      title: <Named key="known" name={person.name} />,
      children: person.headline,
      after: (
        <>
          <p className={tap['saved']}>
            <KeptTick />
            <span>A contact on {named}.</span>
          </p>
          <div className={styles['ways']}>
            <OpenIt id={id} variant="cta" />
            {to !== undefined && chosen !== undefined && (
              <Button
                variant="link"
                onPress={() => {
                  setStep({ is: 'picking', person, address, to, chosen });
                }}
              >
                Add to another application
              </Button>
            )}
          </div>
          {failed !== undefined && <Failed error={failed} site={site} />}
        </>
      ),
    };
  };

  const offered = (to: Beside['to'] | undefined, { failed, back }: Said = {}): Shows => {
    // With one there's nothing to pick, so the line says which it is and the press adds them.
    const only = to?.length === 1 ? to[0] : undefined;
    const press = async () => {
      setStep({ is: 'pressed', to });
      const opened = await people.open(tabId);
      if (opened.is === 'failed') setStep({ is: 'offered', failed: opened.error });
      else if (opened.is === 'none') setStep({ is: 'offered', back: true });
      else {
        const { is: _, ...pick } = opened;
        // Still the only one, and the one the line named.
        if (only !== undefined && pick.to.length === 1 && pick.chosen.id === only.id) {
          await add(pick, pick.chosen);
        } else setStep({ is: 'picking', ...pick });
      }
    };
    const waiting = only === undefined ? 'Reading…' : 'Adding…';
    const label = only === undefined ? 'Add to an application' : 'Add them';
    return {
      title: (
        <>
          add this <Highlighter size="title">person.</Highlighter>
        </>
      ),
      children: offerWords(to, explained.explain ?? true),
      ...(to?.length !== 0 && {
        action: {
          label: long ? waiting : label,
          onPress: () => void press(),
          pending: step.is === 'pressed',
        },
      }),
      after: failed !== undefined && <Failed error={failed} site={site} />,
      focus: back === true && 'offered',
    };
  };

  const shows = () => {
    if (step.is === 'picking') return picking(step);
    if (step.is === 'added') return justAdded(step);
    if (step.is === 'pressed') return offered(step.to);
    return on === undefined ? offered(to, step) : known(on, step);
  };
  return <EmptyState turns {...shows()} />;
}

/**
 * The offer's line. With nothing to add them to, it says why, and with one, which it is, however
 * often they've been here; else what's read and where it's kept, until they've used it.
 */
function offerWords(to: Beside['to'] | undefined, explain: boolean): string | undefined {
  const [first, second] = to ?? [];
  if (to !== undefined && first === undefined) return NONE;
  if (first === undefined || second !== undefined) return explain ? ASK : undefined;
  return explain ? `${READ} ${first.named}.` : `They’d be a contact on ${first.named}.`;
}

/** What went wrong at a press, on the card under its ways on. */
function Failed({ error, site }: { error: ErrorEntry; site: SiteName }) {
  return <Failure error={error} className={saving['unsaved']} step="applications" site={site} />;
}

/** A contact's name as the headline: its first word on the highlighter, sweeping in as `now`. */
function Named({ name, now = false }: { name: string; now?: boolean }) {
  const [first = '', ...rest] = name.trim().split(/\s+/u);
  return (
    <>
      <Highlighter size="title" {...(now && first.length <= MOST_SWEPT && { sweepAt: 1 })}>
        {first}
      </Highlighter>
      {rest.length > 0 && ` ${rest.join(' ')}`}
    </>
  );
}

/** Which application to add them to, and the press. */
function PickOne({
  pick: { to, chosen },
  adding,
  onChoose,
  onAdd,
  onCancel,
}: {
  pick: Pick;
  adding: boolean;
  onChoose: (to: ToAddTo) => void;
  onAdd: () => void;
  onCancel: () => void;
}) {
  const label = useId();
  const long = useLongWait(adding);
  return (
    <>
      <div className={styles['pick']} data-depth={DEPTH.picking}>
        <span id={label} className={styles['label']}>
          Application
        </span>
        <div className={styles['box']}>
          <Select
            aria-labelledby={label}
            options={to.map(({ id, named }) => ({ id, label: named }))}
            value={chosen.id}
            isDisabled={adding}
            onChange={(id) => {
              const next = to.find((each) => each.id === id);
              if (next !== undefined) onChoose(next);
            }}
          />
        </div>
      </div>
      <div className={styles['ways']} data-depth={DEPTH.picking}>
        <Button variant="cta" isPending={adding} onPress={onAdd}>
          {long ? 'Adding…' : 'Add them'}
        </Button>
        <Button variant="link" isDisabled={adding} onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}

/** Just added: the tick and where, which takes focus so it's read out, the way there, and Undo. */
function Added({
  id,
  site,
  undo,
  children,
}: {
  /** The application they're on. */
  id: string;
  site: SiteName;
  /** Takes them off again: whether it did. */
  undo: () => Promise<boolean>;
  /** Where they're a contact, as a sentence. */
  children: ReactNode;
}) {
  const said = useRef<HTMLParagraphElement>(null);
  const [stays, setStays] = useState(false);
  useEffect(() => {
    said.current?.focus();
  }, []);
  return (
    <>
      <p role="status" ref={said} tabIndex={-1} className={tap['saved']} data-depth={DEPTH.added}>
        <KeptTick />
        <span>{children}</span>
      </p>
      <div className={styles['ways']} data-depth={DEPTH.added}>
        <OpenIt id={id} variant="cta" />
        <Button
          variant="link"
          onPress={() => {
            setStays(false);
            void undo().then((off) => {
              setStays(!off);
            });
          }}
        >
          Undo
        </Button>
      </div>
      {stays && <Failed error={ERRORS.personNotOff} site={site} />}
    </>
  );
}
