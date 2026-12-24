import { linkedInPersonAddress } from '../../page/person/linkedin-person';
import { linkedInJobAddress } from '../../page/posting/linkedin-job';
import { siteNamed } from '../../report/report';
import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import type { Speech } from '../../ui/components/SayIt';
import { AddPerson } from './AddPerson';
import type { AddingPeople } from './adding-people';
import { JobSaved } from './JobSaved';
import { KeptHere } from './KeptHere';
import { useExplained, type LinkedInUse } from './linkedin-use';
import type { Saving } from './saving';
import { SaveJobOffer } from './SaveJobOffer';
import { useFitOf } from './use-fit-of';
import { useSaveJob } from './use-save-job';

/**
 * The button that reads LinkedIn's Easy Apply, named for the form it reads: on a job's page there's
 * no form to call "this" until Easy Apply is open. The line there with nothing to fill has it too.
 */
export const READ_EASY_APPLY = 'Read Easy Apply';

// In the order the person does it (DESIGN 7, "Where"), and none opens with "fillfree" on the
// brand ground (DESIGN 4). The names held together: "Easy" never ends a line without "Apply",
// nor the button's name a line in its middle.
const ASK = 'Open Easy Apply on the job, then press “Read Easy Apply” here.';
const OR_SAVE = `${ASK} Or save the job for later.`;

/**
 * The panel on LinkedIn, where fillfree reads a page only when asked (SPEC 2.6): "Read Easy Apply"
 * and, with a job open, "Save this job" under it, or, where it's kept already, known from the
 * address alone, the job in its own place under the card. Saved, it takes the state's place until
 * "Skip" or "Done". Another job open starts afresh. On someone's own page, it offers to add them
 * to an application instead (SPEC 4.10), each person's page afresh.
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
  const job = linkedInJobAddress(page);
  const profile = linkedInPersonAddress(page);
  const save = useSaveJob(saving, job === undefined ? undefined : { tabId, address: job });
  // Worked out while the job just saved shows, so it's there by the time "Done" brings it back.
  const fit = useFitOf(
    saving?.fitOf,
    save.pressed.is === 'saved' ? save.pressed.job.id : save.kept?.id,
  );
  const explained = useExplained(linkedIn, 'job', page);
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
  if (save.pressed.is === 'saved') {
    return (
      <JobSaved
        job={save.pressed.job}
        fitOf={saving?.fitOf}
        keepWhy={save.keepWhy}
        speech={speech}
        undo={save.undo}
        onDone={save.done}
      />
    );
  }
  // Offered from the start, as most jobs aren't kept: the job comes under the card, whole, once
  // it's found kept.
  const offered = save.offered && !save.kept;
  // Until it's known whether they've used it, nothing: the sentence would show and then go.
  if (explained.explain === undefined) return null;
  return (
    <>
      <EmptyState
        title={
          <>
            on LinkedIn, you <Highlighter size="title">start</Highlighter> it.
          </>
        }
        action={{
          label: READ_EASY_APPLY,
          onPress: () => {
            explained.used();
            onRead();
          },
        }}
        after={
          <SaveJobOffer
            save={{
              ...save,
              save: () => {
                explained.used();
                save.save();
              },
            }}
            surface="brand"
            site={siteNamed(page)}
          />
        }
      >
        {explained.explain ? (offered ? OR_SAVE : ASK) : undefined}
      </EmptyState>
      {save.kept && fit !== undefined && (
        <KeptHere job={save.kept} fit={fit ?? undefined} focus={save.back} />
      )}
    </>
  );
}
