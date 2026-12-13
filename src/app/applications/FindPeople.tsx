import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_CONTACTS, type Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import type { ApplicationChanges } from './application-changes';
import { shownAddress } from './contact-details';
import { peopleSearches } from './people-search';
import { notYetContacts, type Found } from './posting-people';
import styles from './application.module.css';

/*
 * "Find people" under an application's contacts (DESIGN 7, "Finding who's hiring"): the people its
 * posting names to reach, each with "Add", which keeps them as a contact; then searches for the
 * people who hire at its company, each opening in a new tab. Someone added leaves for the list
 * above, focus going to the next "Add", else the first search; one that can't be kept stays, and
 * it's said under the group, with its code. Nothing with no company and no one found.
 */

/** The searches for the people who hire at a company, each by its words. */
function searchesFor(company: string) {
  const { linkedin, google } = peopleSearches(company);
  return [
    { href: linkedin, words: `Recruiters at ${company}, on LinkedIn` },
    { href: google, words: `Recruiters and hiring managers at ${company}, on Google` },
  ];
}

/** Someone found, by the way to reach them that's theirs alone. */
const keyOf = ({ email, link, name }: Found) => email ?? link ?? name;

export function FindPeople({
  id,
  company,
  contacts,
  found,
  changes,
}: {
  id: string;
  company?: string | undefined;
  contacts: readonly Contact[];
  /** Who its posting names to reach (`postingPeople`). */
  found: readonly Found[];
  changes: Pick<ApplicationChanges, 'add'>;
}) {
  const title = useId();
  const shown = useContext(ShownAt);
  const group = useRef<HTMLDivElement>(null);
  /** Those being added, gone from here from the press until they're kept as contacts. */
  const [adding, setAdding] = useState<readonly Found[]>([]);
  const [failed, setFailed] = useState<ErrorEntry>();
  const [said, setSaid] = useState('');
  /**
   * Where focus goes once the row pressed has gone: the "Add" of the one by `next`, else the first
   * search.
   */
  const follow = useRef<{ next?: string | undefined } | undefined>(undefined);
  const named = company?.trim() ?? '';
  // Kept as a contact, someone is no longer being added: deleted later, they're offered again.
  const pending = notYetContacts(adding, contacts);
  if (pending.length !== adding.length) setAdding(pending);
  // With 50 contacts kept, nothing can be added: the searches alone.
  const offered =
    contacts.length >= MOST_CONTACTS
      ? []
      : notYetContacts(found, contacts).filter(
          (each) => !pending.some((added) => keyOf(added) === keyOf(each)),
        );

  useLayoutEffect(() => {
    const want = follow.current;
    if (want === undefined) return;
    follow.current = undefined;
    const part = group.current;
    const next = want.next;
    focusOnceReachable(
      (next === undefined
        ? undefined
        : part?.querySelector<HTMLElement>(`[data-found="${CSS.escape(next)}"]`)) ??
        part?.querySelector<HTMLElement>('[data-searches] a') ??
        part?.closest('section')?.querySelector<HTMLElement>('[data-opens]'),
    );
  });

  if (named === '' && offered.length === 0) return null;

  const add = async (person: Found) => {
    const at = offered.indexOf(person);
    const after = offered[at + 1] ?? offered[at - 1];
    follow.current = { next: after === undefined ? undefined : keyOf(after) };
    setAdding((now) => [...now, person]);
    let kept: unknown;
    try {
      kept = await changes.add(id, 'contacts', person);
      if (kept === undefined) throw new Error('The application is gone from the tracker.');
    } catch (error) {
      logger.error('Applications: someone found in a posting couldn’t be added', error);
      setAdding((now) => now.filter((each) => each !== person));
      setFailed(ERRORS.contactUnsaved);
      return;
    }
    setFailed(undefined);
    setSaid(`Added ${person.name}.`);
  };

  const searches = named === '' ? [] : searchesFor(named);

  return (
    <div ref={group} role="group" className={styles['find']} aria-labelledby={title}>
      <h4 id={title} className={styles['findTitle']}>
        Find people
      </h4>
      {offered.length > 0 && (
        <ul className={styles['foundList']}>
          {offered.map((person) => (
            <FoundRow key={keyOf(person)} person={person} onAdd={() => void add(person)} />
          ))}
        </ul>
      )}
      {searches.length > 0 && (
        <>
          <ul className={styles['findLinks']} data-searches>
            {searches.map(({ href, words }) => (
              <li key={href}>
                <ButtonLink
                  variant="link"
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${words}, opens in a new tab`}
                >
                  {words}
                </ButtonLink>
              </li>
            ))}
          </ul>
          <p className={styles['findLine']}>
            Each opens in a new tab. fillfree doesn’t read those pages.
          </p>
        </>
      )}
      {failed !== undefined && <Failure error={failed} className={styles['problem']} {...shown} />}
      <VisuallyHidden>
        <p aria-live="polite">{said}</p>
      </VisuallyHidden>
    </div>
  );
}

/**
 * Someone found, as a contact's row reads: their name, or their address where the posting gives
 * only that; where they're from, or what they do; the way to reach them, where it isn't their
 * name already; and on the right, "Add".
 */
function FoundRow({ person, onAdd }: { person: Found; onAdd: () => void }) {
  const { name, role, email, link } = person;
  return (
    <li className={styles['contact']}>
      <div className={styles['contactText']}>
        <span className={styles['contactName']}>{name}</span>
        <span className={styles['day']}>{role ?? 'In the posting'}</span>
        {email !== undefined && email !== name && (
          <span className={styles['reach']}>
            <ButtonLink variant="link" href={`mailto:${email}`}>
              {email}
            </ButtonLink>
          </span>
        )}
        {link !== undefined && (
          <span className={styles['reach']}>
            <ButtonLink variant="link" href={link} target="_blank" rel="noreferrer">
              {shownAddress(link)}
            </ButtonLink>
          </span>
        )}
      </div>
      <Button
        variant="secondary"
        data-found={keyOf(person)}
        aria-label={`Add ${name} to contacts`}
        onPress={onAdd}
      >
        Add
      </Button>
    </li>
  );
}
