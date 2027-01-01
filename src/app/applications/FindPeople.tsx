import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { ERRORS, NAMED_ERRORS, named as namedError, type ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { Site } from '../../research/site';
import { MOST_CONTACTS, type Contact } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { WaitWords } from '../../ui/components/Waiting';
import { Refused } from '../../ui/components/States';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import type { ApplicationChanges } from './application-changes';
import { shownAddress } from './contact-details';
import type { SiteLook } from './people-reads';
import { peopleSearches } from './people-search';
import { notYetContacts, type Found } from './posting-people';
import styles from './application.module.css';

/*
 * "Find people" under an application's contacts (DESIGN 7, "Finding who's hiring"): the people its
 * posting names to reach, each with "Add", which keeps them as a contact; where the posting links
 * to the company's own site, "Look for people" there, its people listed in the button's place;
 * then searches for the people who hire at its company, each opening in a new tab. Someone added
 * leaves for the list above, focus going to the next "Add", else the site's button, else the first
 * search; one that can't be kept stays, and it's said under the group, with its code. Nothing with
 * no company, no one found and no site.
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

/** Where looking for people on the company's site stands. */
type Look =
  | { step: 'idle' }
  | { step: 'looking' }
  | { step: 'read'; people: readonly Found[] }
  | { step: 'refused' }
  | { step: 'failed' };

/** What the site's line says, by where looking stands, with how many it offers. */
function siteLine(look: Look, domain: string, offered: number): string | undefined {
  switch (look.step) {
    case 'looking':
      return `Looking for people on ${domain}`;
    case 'read':
      if (look.people.length === 0) return `No one who hires is named on ${domain}.`;
      return offered === 0 ? `No one else on ${domain} to add.` : `On ${domain}`;
    case 'refused':
    case 'idle':
    case 'failed':
      return undefined;
  }
}

export function FindPeople({
  id,
  company,
  contacts,
  found,
  site,
  look,
  changes,
}: {
  id: string;
  company?: string | undefined;
  contacts: readonly Contact[];
  /** Who its posting names to reach (`postingPeople`). */
  found: readonly Found[];
  /** The company's own site, where its posting links to one (`siteOf`). */
  site?: Site | undefined;
  /** Looks for people on a site, asking the browser for it first (`lookingOnSites`). */
  look?: ((site: Site) => Promise<SiteLook>) | undefined;
  changes: Pick<ApplicationChanges, 'add'>;
}) {
  const title = useId();
  const shown = useContext(ShownAt);
  const group = useRef<HTMLDivElement>(null);
  /** Those being added, gone from here from the press until they're kept as contacts. */
  const [adding, setAdding] = useState<readonly Found[]>([]);
  const [failed, setFailed] = useState<ErrorEntry>();
  const [said, setSaid] = useState('');
  const [looked, setLooked] = useState<Look>({ step: 'idle' });
  /** What takes focus once the page shows a change: an "Add", a search, the site's button. */
  const follow = useRef<((part: HTMLElement) => HTMLElement | null | undefined) | undefined>(
    undefined,
  );
  const named = company?.trim() ?? '';
  // Kept as a contact, someone is no longer being added: deleted later, they're offered again.
  const pending = notYetContacts(adding, contacts);
  if (pending.length !== adding.length) setAdding(pending);
  // With 50 contacts kept, nothing can be added: the searches alone.
  const full = contacts.length >= MOST_CONTACTS;
  const offer = (people: readonly Found[]) =>
    full
      ? []
      : notYetContacts(people, contacts).filter(
          (each) => !pending.some((added) => keyOf(added) === keyOf(each)),
        );
  const offered = offer(found);
  // Someone the site names whom the posting names too is offered once, from the posting.
  const fromSite = (looked.step === 'read' ? offer(looked.people) : []).filter(
    (each) => !offered.some((other) => keyOf(other) === keyOf(each)),
  );
  const onSite = full || look === undefined ? undefined : site;

  useLayoutEffect(() => {
    const want = follow.current;
    const part = group.current;
    if (want === undefined || part === null) return;
    follow.current = undefined;
    focusOnceReachable(want(part));
  });

  if (named === '' && offered.length === 0 && onSite === undefined) return null;

  const add = async (person: Found) => {
    const all = [...offered, ...fromSite];
    const at = all.indexOf(person);
    const after = all[at + 1] ?? all[at - 1];
    follow.current = (part) =>
      (after === undefined
        ? undefined
        : part.querySelector<HTMLElement>(`[data-found="${CSS.escape(keyOf(after))}"]`)) ??
      part.querySelector<HTMLElement>('[data-site-look]') ??
      part.querySelector<HTMLElement>('[data-searches] a') ??
      part.closest('section')?.querySelector<HTMLElement>('[data-opens]');
    setAdding((now) => [...now, person]);
    let kept: unknown;
    try {
      kept = await changes.add(id, 'contacts', person);
      if (kept === undefined) throw new Error('The application is gone from the tracker.');
    } catch (error) {
      logger.error('Applications: someone found for an application couldn’t be added', error);
      setAdding((now) => now.filter((each) => each !== person));
      setFailed(ERRORS.contactUnsaved);
      return;
    }
    setFailed(undefined);
    setSaid(`Added ${person.name}.`);
  };

  // Called straight from the press, so the browser can ask for the site.
  const lookOn = (at: Site, looking: (site: Site) => Promise<SiteLook>) => {
    const reading = looking(at);
    follow.current = (part) => part.querySelector<HTMLElement>('[data-site-line]');
    setLooked({ step: 'looking' });
    // The line is read as it takes focus; cleared here, the answer is said even when it's the last.
    setSaid('');
    void reading.then((result) => {
      if (!result.read) {
        follow.current = (part) => part.querySelector<HTMLElement>('[data-site-look]');
        setLooked({ step: result.refused ? 'refused' : 'failed' });
        return;
      }
      const count = result.people.length;
      if (count > 0) {
        follow.current = (part) =>
          part.querySelector<HTMLElement>('[data-site-people] [data-found]') ??
          part.querySelector<HTMLElement>('[data-site-line]');
      }
      setLooked({ step: 'read', people: result.people });
      setSaid(
        count === 0
          ? `No one who hires is named on ${at.domain}.`
          : `Found ${count === 1 ? 'one person' : `${String(count)} people`} on ${at.domain}.`,
      );
    });
  };

  const searches = named === '' ? [] : searchesFor(named);
  const line = onSite === undefined ? undefined : siteLine(looked, onSite.domain, fromSite.length);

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
      {onSite !== undefined && look !== undefined && (
        <div className={styles['onSite']}>
          {(looked.step === 'idle' || looked.step === 'refused' || looked.step === 'failed') && (
            <NeedsInternet>
              <Button
                variant="secondary"
                data-site-look
                onPress={() => {
                  lookOn(onSite, look);
                }}
              >
                Look for people on {onSite.domain}
              </Button>
            </NeedsInternet>
          )}
          {line !== undefined && (
            <p className={styles['siteLine']} data-site-line tabIndex={-1}>
              {looked.step === 'looking' ? <WaitWords>{line}</WaitWords> : line}
            </p>
          )}
          {looked.step === 'refused' && (
            <Refused title={`You didn’t allow ${onSite.domain}.`}>
              fillfree hasn’t read it. To look there, try again and say yes when your browser asks.
            </Refused>
          )}
          {looked.step === 'failed' && (
            <Failure
              error={namedError(NAMED_ERRORS.sitePeopleUnread, onSite.domain)}
              className={styles['problem']}
              {...shown}
            />
          )}
          {fromSite.length > 0 && (
            <ul className={styles['foundList']} data-site-people>
              {fromSite.map((person) => (
                <FoundRow key={keyOf(person)} person={person} onAdd={() => void add(person)} />
              ))}
            </ul>
          )}
        </div>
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
 * only that; where they're from, or what they do; and beside both on the right, "Add"; under them,
 * across the row, the way to reach them, where it isn't their name already.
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
      <div className={styles['contactWays']}>
        <Button
          variant="secondary"
          data-found={keyOf(person)}
          aria-label={`Add ${name} to contacts`}
          onPress={onAdd}
        >
          Add
        </Button>
      </div>
    </li>
  );
}
