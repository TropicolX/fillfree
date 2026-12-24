import { useContext, useSyncExternalStore } from 'react';
import { DashboardAddress } from '../../errors/Failure';
import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import { Whole } from '../../ui/components/Whole';
import type { Live } from '../live';
import { CHANGE_FEED, hrefOf } from '../router';
import { useExplainedBy, type Use } from './linkedin-use';
import type { Kept } from './new-jobs';
import savingStyles from './saving.module.css';

const never = () => () => undefined;

/**
 * The panel's opening card beside no job (DESIGN 7, "The panel's opening card, once used"): its
 * line, the way to a job, and what the panel does and the page menu's way to save a job until the
 * person has filled a form or saved a job from the panel once. It waits while that's read, and
 * while the jobs are, so nothing shows to be taken away; read each time it's shown, so a use made
 * on a form since counts.
 */
export function AloneCard({
  formUse,
  kept,
  focus,
}: {
  formUse?: Use | undefined;
  /** The jobs the feed has kept (`keptView`), for the button; without it there's none. */
  kept?: Live<Kept | 'unread' | undefined> | undefined;
  focus: boolean;
}) {
  const { explain } = useExplainedBy(formUse);
  const dashboard = useContext(DashboardAddress);
  const jobs = useSyncExternalStore(kept?.subscribe ?? never, () => kept?.value());
  if (explain === undefined || (kept !== undefined && jobs === undefined)) return null;
  return (
    <EmptyState
      title={
        <>
          open a job to <Highlighter size="title">start.</Highlighter>
        </>
      }
      focus={focus}
      {...(jobs === undefined
        ? {}
        : {
            // None kept yet, the boards they come from; jobs that can't be read are the Jobs
            // page's to say.
            action:
              jobs !== 'unread' && !jobs.any
                ? {
                    label: 'Pick your job boards',
                    href: `${dashboard}${CHANGE_FEED}`,
                    newTab: true,
                  }
                : { label: 'Find a job', href: `${dashboard}${hrefOf('jobs')}`, newTab: true },
          })}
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
  );
}
