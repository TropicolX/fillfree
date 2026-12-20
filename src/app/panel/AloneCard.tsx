import { Highlighter } from '../../ui/components/Brand';
import { EmptyState } from '../../ui/components/States';
import { Whole } from '../../ui/components/Whole';
import { useExplainedBy, type Use } from './linkedin-use';
import savingStyles from './saving.module.css';

/**
 * The panel's opening card beside no job (DESIGN 7, "The panel's opening card, once used"): its
 * line, and what the panel does and the page menu's way to save a job until the person has filled a
 * form or saved a job from the panel once. It waits while that's read, so nothing shows to be taken
 * away; read each time it's shown, so a use made on a form since counts.
 */
export function AloneCard({ formUse, focus }: { formUse?: Use | undefined; focus: boolean }) {
  const { explain } = useExplainedBy(formUse);
  if (explain === undefined) return null;
  return (
    <EmptyState
      title={
        <>
          open a job to <Highlighter size="title">start.</Highlighter>
        </>
      }
      focus={focus}
      {...(explain
        ? {
            after: (
              <p className={savingStyles['menuTip']}>
                to save a job from any site, <Whole>right-click</Whole> its page and choose{' '}
                <span className={savingStyles['menuItem']}>“Save this job to fillfree”</span>.
              </p>
            ),
          }
        : {})}
    >
      {explain
        ? 'on a job page, fillfree reads the form when you ask, and fills it in with you.'
        : undefined}
    </EmptyState>
  );
}
