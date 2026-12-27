import { useSyncExternalStore } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { placesWords } from '../feed/board-places';
import type { JobBoard } from '../feed/job-board';
import { keepPlaces } from '../feed/keep-places';
import { PlacesPopover } from '../feed/PlacesPopover';
import { useBoardFiles } from '../feed/use-board-files';
import shell from '../shell.module.css';
import { SettingsSection } from './SettingsSection';
import { StartupJobs } from './StartupJobs';
import type { StartupJobsKey } from './startup-jobs-key';

/*
 * Settings' "Software jobs" (DESIGN 7, "The job board on the Jobs page"): the countries whose jobs
 * they see, to change, and where someone the Jobs page doesn't ask, or who said "Not now", turns
 * them on.
 */

/** Words with their first letter a capital, as they stand alone. */
const asSentence = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

export function SoftwareJobs({
  board,
  startupJobs,
  opened = false,
}: {
  board: Pick<JobBoard, 'now' | 'choose' | 'ask'>;
  /** Their own key for Startup Jobs, once they've chosen countries to read it for. */
  startupJobs?: StartupJobsKey | undefined;
  /** The page was opened for that key. */
  opened?: boolean;
}) {
  const now = useSyncExternalStore(board.now.subscribe, board.now.value);
  const index = now?.index;
  const { files, again } = useBoardFiles(
    board.ask,
    now !== undefined && index === undefined ? 'the index' : '',
  );
  const chosen = now?.places ?? [];
  return (
    <SettingsSection
      id="settings-software"
      title="Software jobs"
      lead="Open jobs from thousands of employers, in the countries you’d work in. They’re matched to your profile in this browser, so your profile isn’t sent."
    >
      {now !== undefined && (
        <>
          {chosen.length > 0 && (
            <p data-glide data-fades-out className={shell['sectionText']}>
              {asSentence(placesWords(chosen, Infinity, 'everywhere'))}
            </p>
          )}
          {index !== undefined ? (
            <PlacesPopover
              index={index}
              chosen={chosen}
              onChoose={(places) => {
                // Their jobs are on the way by the time the Jobs page is opened.
                void keepPlaces(board, places).then((kept) => (kept ? board.ask() : undefined));
              }}
            >
              <Button variant="secondary">
                {chosen.length > 0 ? 'Change countries' : 'Choose countries'}
              </Button>
            </PlacesPopover>
          ) : files === 'failed' ? (
            <>
              <Failure error={ERRORS.boardUnreached} step="settings" />
              <Button variant="secondary" onPress={again}>
                Try again
              </Button>
            </>
          ) : (
            <Button variant="secondary" isPending>
              Choose countries
            </Button>
          )}
          {startupJobs !== undefined && chosen.length > 0 && (
            <StartupJobs startupJobs={startupJobs} opened={opened} />
          )}
        </>
      )}
    </SettingsSection>
  );
}
