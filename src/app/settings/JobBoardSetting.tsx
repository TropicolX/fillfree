import { useCallback, useSyncExternalStore } from 'react';
import { ERRORS } from '../../errors/errors';
import { useNoRoom } from '../../errors/MakeRoom';
import { Trouble } from '../../errors/Trouble';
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
 * Settings' "Job board" (DESIGN 7, "The job board on the Jobs page"): the countries whose jobs
 * they see, to change, and where someone who said "Not now" on the Jobs page turns them on.
 */

/** Words with their first letter a capital, as they stand alone. */
const asSentence = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

export function JobBoardSetting({
  board,
  startupJobs,
  opened = false,
}: {
  board: Pick<JobBoard, 'now' | 'choose' | 'ask'>;
  /** Their own key for Startup Jobs, which says itself when it has a place here. */
  startupJobs?: StartupJobsKey | undefined;
  /** The page was opened for that key. */
  opened?: boolean;
}) {
  const now = useSyncExternalStore(board.now.subscribe, board.now.value);
  const isUnread = useSyncExternalStore(board.now.subscribe, () => board.now.isUnread?.() ?? false);
  const counts = now?.counts;
  const noRoom = useNoRoom();
  // The jobs themselves are for the Jobs page to ask for, or for a choice made here.
  const askCounts = useCallback(() => board.ask('counts'), [board]);
  const { files, again } = useBoardFiles(
    askCounts,
    now !== undefined && counts === undefined ? 'the counts' : '',
  );
  const chosen = now?.places ?? [];
  const change = chosen.length > 0 ? 'Change countries' : 'Choose countries';
  return (
    <SettingsSection
      id="settings-job-board"
      title="Job board"
      lead="Open jobs from thousands of employers, in every country or the ones you choose. They’re matched to your profile in this browser, so your profile isn’t sent."
    >
      {isUnread && <Trouble error={ERRORS.settingsRead} step="settings" />}
      {now !== undefined && (
        <>
          {chosen.length > 0 && (
            <p data-glide data-fades-out className={shell['sectionText']}>
              {asSentence(placesWords(chosen, Infinity, 'everywhere'))}
            </p>
          )}
          {counts !== undefined ? (
            <PlacesPopover
              counts={counts}
              chosen={chosen}
              onChoose={(places) => {
                // Their jobs are on the way by the time the Jobs page is opened.
                void keepPlaces(board, places).then((kept) => (kept ? board.ask() : undefined));
              }}
            >
              <Button variant="secondary">{change}</Button>
            </PlacesPopover>
          ) : files === 'failed' ? (
            <Trouble
              error={noRoom ? ERRORS.boardNoRoom : ERRORS.boardUnreached}
              step="settings"
              onAgain={again}
            />
          ) : (
            <Button variant="secondary" isPending>
              {change}
            </Button>
          )}
          {startupJobs !== undefined && <StartupJobs startupJobs={startupJobs} opened={opened} />}
        </>
      )}
    </SettingsSection>
  );
}
