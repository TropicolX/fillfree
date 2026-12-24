import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { STRONG_FIT } from '../../jobs/fit/fit';
import { linkedInJobAddress } from '../../page/posting/linkedin-job';
import { siteNamed } from '../../report/report';
import { STAGE_NAMES } from '../applications/board';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { FitScore } from '../../ui/components/Progress';
import type { Speech } from '../../ui/components/SayIt';
import { EmptyState } from '../../ui/components/States';
import tap from '../../ui/components/tap-card.module.css';
import type { FitHere } from './fit-here';
import { HowYouFit } from './HowYouFit';
import styles from './job-here.module.css';
import { JobSaved, KeptTick, OpenIt } from './JobSaved';
import { useExplained, type LinkedInUse } from './linkedin-use';
import { SaveButton, Unsaved } from './SaveJobOffer';
import type { KeptJob, Saving } from './saving';
import { useFitOf } from './use-fit-of';
import { useSaveJob, type SaveJob } from './use-save-job';
import { Ways } from './Ways';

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

/** The longest title set at the headline's size: a longer one is a size down. */
const MOST_AT_FULL = 24;

/** The job beside the panel as far as it's kept, with how they fit it: none of either where not. */
interface Known {
  kept: KeptJob | null;
  fit: FitHere | null;
}

/**
 * What's known of the job from its address, whole or not at all: until it's looked up, and its fit
 * is worked out, what was known of the page before it, so the card goes from one job to the next
 * and never through a third thing, and one job's fit is never beside another's name.
 */
function useKnown(save: SaveJob, fit: FitHere | null | undefined): Known | undefined {
  const [last, setLast] = useState<Known>();
  const kept = save.offered ? save.kept : null;
  if (kept === undefined || (kept !== null && fit === undefined)) return last;
  const now = { kept, fit: kept === null ? null : (fit ?? null) };
  if (last?.kept !== now.kept || last.fit !== now.fit) setLast(now);
  return now;
}

/**
 * A job on LinkedIn, on the panel's head card (DESIGN 7, "A job on LinkedIn gets the head card,
 * and keeps it"): "Read Easy Apply" and "Save this job"; or, kept already, which is known from the
 * page's address alone, the job itself, with how they fit it under the card. Saved, it takes the
 * card's place until "Skip" or "Done". With no job open there's nothing to save.
 */
export function JobHere({
  tabId,
  page,
  saving,
  speech,
  linkedIn,
  onRead,
}: {
  tabId: number;
  /** The page's address, with the job open in it. */
  page: string;
  /** Left out where nothing can be saved. */
  saving: Saving | undefined;
  /** The browser's recognition, where it would hear, for a saved job's line. */
  speech?: Speech | undefined;
  /** Whether they've read or saved a job here before, after which the card doesn't explain itself. */
  linkedIn?: LinkedInUse | undefined;
  onRead: () => void;
}) {
  const job = linkedInJobAddress(page);
  const save = useSaveJob(saving, job === undefined ? undefined : { tabId, address: job });
  // Worked out while the job just saved shows, so it's there by the time "Done" brings it back.
  const fit = useFitOf(
    saving?.fitOf,
    save.pressed.is === 'saved' ? save.pressed.job.id : save.kept?.id,
  );
  const known = useKnown(save, fit);
  const { explain, used } = useExplained(linkedIn, 'job', page);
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
  // Until it's known whether they've used it, nothing: the sentence would show and then go.
  if (known === undefined || explain === undefined) return null;
  const { kept } = known;
  const read = (
    <Button
      variant="cta"
      onPress={() => {
        used();
        onRead();
      }}
    >
      {READ_EASY_APPLY}
    </Button>
  );
  if (kept !== null) {
    return (
      <>
        <EmptyState
          turns
          {...headOf(kept, known.fit)}
          after={
            <>
              <Stands job={kept} focus={save.back} />
              {explain && <p className={styles['how']}>{ASK}</p>}
              <Ways>
                {read}
                <OpenIt id={kept.id} />
              </Ways>
            </>
          }
        />
        {known.fit !== null && <HowYouFit fit={known.fit} />}
      </>
    );
  }
  const saves = {
    ...save,
    save: () => {
      used();
      save.save();
    },
  };
  return (
    <EmptyState
      turns
      title={save.offered && !explain ? FILL_OR_SAVE : YOU_START}
      after={
        <>
          <Ways>
            {read}
            {save.offered && <SaveButton save={saves} variant="link" />}
          </Ways>
          <Unsaved save={save} site={siteNamed(page)} />
        </>
      }
    >
      {explain ? (save.offered ? OR_SAVE : ASK) : undefined}
    </EmptyState>
  );
}

/** Until they've used it once, and with no job open. */
const YOU_START = (
  <>
    on LinkedIn, you <Highlighter size="title">start</Highlighter> it.
  </>
);

/** From then on, the two things to do with a job. */
const FILL_OR_SAVE = (
  <>
    <Highlighter size="title">fill</Highlighter> it, or save it.
  </>
);

/**
 * A kept job as the card's head: its title, its company, and its fit score at their right. An
 * application begun by an answer has no listing, so no name to show.
 */
function headOf(
  { title, company }: KeptJob,
  fit: FitHere | null,
): Pick<ComponentProps<typeof EmptyState>, 'title' | 'children' | 'aside'> {
  if (title === '') return { title: YOU_START };
  return {
    title: title.length > MOST_AT_FULL ? <span className={styles['long']}>{title}</span> : title,
    children: company,
    ...(fit !== null && {
      aside: <FitScore score={fit.score} strong={fit.score >= STRONG_FIT} size="head" />,
    }),
  };
}

/** Where a kept job stands. Back from the job just saved, it takes the focus, so it's read out. */
function Stands({ job, focus }: { job: KeptJob; focus: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) line.current?.focus();
  }, [focus]);
  return (
    <p role="status" ref={line} tabIndex={-1} className={tap['saved']}>
      <KeptTick />
      <span>In your applications, at {STAGE_NAMES[job.stage]}.</span>
    </p>
  );
}
