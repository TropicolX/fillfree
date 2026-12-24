import { linkedInPersonAddress } from '../../page/person/linkedin-person';
import { siteNamed } from '../../report/report';
import type { Speech } from '../../ui/components/SayIt';
import { AddPerson } from './AddPerson';
import type { AddingPeople } from './adding-people';
import { JobHere } from './JobHere';
import type { LinkedInUse } from './linkedin-use';
import type { Saving } from './saving';

/**
 * The panel on LinkedIn, where fillfree reads a page only when asked (SPEC 2.6): the job there, to
 * fill or to save; or on someone's own page, adding them to an application (SPEC 4.10), each
 * person's page afresh.
 */
export function AskHere({
  tabId,
  page,
  saving,
  people,
  speech,
  linkedIn,
  onRead,
}: {
  tabId: number;
  /** The page's address, with the job open in it. */
  page: string;
  /** Left out where nothing can be saved. */
  saving: Saving | undefined;
  /** Left out where no one can be added. */
  people?: AddingPeople | undefined;
  /** The browser's recognition, where it would hear, for a saved job's line. */
  speech?: Speech | undefined;
  /** Whether they've used these states before, which then don't explain themselves. */
  linkedIn?: LinkedInUse | undefined;
  onRead: () => void;
}) {
  const profile = linkedInPersonAddress(page);
  if (profile !== undefined && people !== undefined) {
    return (
      <AddPerson
        key={profile}
        tabId={tabId}
        address={profile}
        people={people}
        site={siteNamed(page)}
        linkedIn={linkedIn}
      />
    );
  }
  return (
    <JobHere
      tabId={tabId}
      page={page}
      saving={saving}
      speech={speech}
      linkedIn={linkedIn}
      onRead={onRead}
    />
  );
}
