import { useContext, useSyncExternalStore } from 'react';
import { DashboardAddress } from '../../errors/Failure';
import { Highlighter } from '../../ui/components/Brand';
import { ButtonLink } from '../../ui/components/Button';
import { EmptyState } from '../../ui/components/States';
import { Whole } from '../../ui/components/Whole';
import type { Live } from '../live';
import { CHANGE_FEED, hrefOf } from '../router';
import { useExplainedBy, type Use } from './linkedin-use';
import type { Kept } from './new-jobs';
import savingStyles from './saving.module.css';
import type { Search } from './search-glance';
import { SearchLeads, useGlance, YourSearch } from './YourSearch';

const never = () => () => undefined;

/**
 * The panel's opening card beside no job (DESIGN 7, "The panel's opening card, once used"): its
 * line, the way to a job, and what the panel does and the page menu's way to save a job until the
 * person has filled a form or saved a job from the panel once; then their search under it. Once
 * they have, their search is the card (`SearchLeads`), where there's one. It waits while that's
 * read, and while the jobs and the search are, so nothing shows to be taken away; read each time
 * it's shown, so a use made on a form since counts.
 */
export function AloneCard({
  formUse,
  kept,
  search,
  focus,
}: {
  formUse?: Use | undefined;
  /** The jobs the feed has kept (`keptView`), for the button; without it there's none. */
  kept?: Live<Kept | 'unread' | undefined> | undefined;
  /** The person's applications and goal (`searchView`). */
  search?: Live<Search | 'unread' | undefined> | undefined;
  focus: boolean;
}) {
  const { explain } = useExplainedBy(formUse);
  const dashboard = useContext(DashboardAddress);
  const jobs = useSyncExternalStore(kept?.subscribe ?? never, () => kept?.value());
  const searched = useSyncExternalStore(search?.subscribe ?? never, () => search?.value());
  const glance = useGlance(search);
  if (
    explain === undefined ||
    (kept !== undefined && jobs === undefined) ||
    (search !== undefined && searched === undefined)
  ) {
    return null;
  }
  // None kept yet, the boards they come from; jobs that can't be read are the Jobs page's to say.
  const way =
    jobs === undefined
      ? undefined
      : jobs !== 'unread' && !jobs.any
        ? { label: 'Pick your job boards', href: `${dashboard}${CHANGE_FEED}`, newTab: true }
        : { label: 'Find a job', href: `${dashboard}${hrefOf('jobs')}`, newTab: true };
  if (!explain && glance !== undefined) {
    return (
      <SearchLeads
        glance={glance}
        focus={focus}
        way={
          way && (
            <ButtonLink variant="cta" href={way.href} target="_blank" rel="noreferrer">
              {way.label}
            </ButtonLink>
          )
        }
      />
    );
  }
  return (
    <>
      <EmptyState
        title={
          <>
            open a job to <Highlighter size="title">start.</Highlighter>
          </>
        }
        focus={focus}
        {...(way === undefined ? {} : { action: way })}
        {...(explain
          ? {
              after: (
                <p className={savingStyles['menuTip']}>
                  To save a job from any site, <Whole>right-click</Whole> its page and choose{' '}
                  <span className={savingStyles['menuItem']}>“Save this job to fillfree”</span>.
                </p>
              ),
            }
          : {})}
      >
        {explain
          ? 'On a job page, fillfree reads the form when you ask, and fills it in with you.'
          : undefined}
      </EmptyState>
      {search !== undefined && <YourSearch view={search} />}
    </>
  );
}
