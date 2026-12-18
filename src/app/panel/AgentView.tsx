import { useEffect, useId, useRef } from 'react';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import { ActivityLog } from '../../ui/components/ActivityLog';
import { Button } from '../../ui/components/Button';
import { OneForYou } from '../../ui/components/OneForYou';
import { ErrorCode } from '../../errors/Failure';
import { WrittenForAnAI } from '../WrittenForAnAI';
import type { AgentShown } from './agent-panel';
import { agentFinishOf, agentStatus, handOverOf } from './agent-words';
import { AskedFields } from './AskedFields';
import { PanelFooter } from './PanelFooter';
import { jobNamed, overJob } from './job-named';
import { RunSaid } from './RunSaid';
import styles from './application.module.css';
import own from './agent-view.module.css';

/**
 * The auto-apply agent's run on the application beside the panel (DESIGN 8's fourth
 * moment): the application it's applying to, where the run is in a sentence, and what it has
 * done as it goes, newest last, with the one under way marked "Now". The panel's header holds
 * the stop while it works. Once it's over, the ways on: back to the form, and where the AI was
 * the trouble, trying again or connecting one.
 */
export function AgentView({
  shown: { state, title, site: where, company },
  onBack,
  onAgain,
  onConnect,
  onCarryOn,
  onAllow,
  onNoAi,
  onShow,
}: {
  shown: AgentShown;
  onBack: () => void;
  onAgain: () => void;
  onConnect: () => void;
  /** Goes on where the run stopped for the person, with their OK on a step it stopped before. */
  onCarryOn: () => void;
  /**
   * Allows fillfree on the site at an address, exactly as the agent was going to it, at the
   * person's press, then goes on.
   */
  onAllow: (url: string) => void;
  /**
   * What they chose where the run stopped for an employer that asks for no AI (SPEC 2.4), for
   * the company it named or the page it stopped at: kept, then the run goes on or goes back.
   */
  onNoAi: (choice: NoAiChoice, at: { address: string; company?: string }) => void;
  /**
   * Shows the person a field the run stopped for on the page, at "Show me": whether it's still
   * there.
   */
  onShow: (id: string) => Promise<boolean>;
}) {
  const heading = useId();
  const name = useRef<HTMLHeadingElement>(null);
  const busy = state.is === 'starting' || state.is === 'working';
  // As the run ends, focus goes to the application's name, where how it ended follows, as it
  // does when a fill ends.
  const was = useRef(busy);
  useEffect(() => {
    if (was.current && !busy) name.current?.focus();
    was.current = busy;
  }, [busy]);
  // Where they said no to a site, the card they answered from goes, and focus with it to the name.
  const notAllowed = state.is === 'ended' && state.ending.why === 'not-allowed';
  useEffect(() => {
    if (notAllowed) name.current?.focus();
  }, [notAllowed]);
  const lines = 'lines' in state ? state.lines : [];
  const planted = 'lines' in state ? (state.planted ?? []) : [];
  // What only the person can do, asked on the card, with the way on and the way back.
  const handOver = handOverOf(state);
  const site =
    state.is === 'ended' &&
    state.ending.why === 'paused' &&
    state.ending.pause.why === 'site-access'
      ? state.ending.pause.url
      : undefined;
  const noAi =
    state.is === 'ended' && state.ending.why === 'paused' && state.ending.pause.why === 'asks-no-ai'
      ? state.ending.pause
      : undefined;
  const view = (
    <article className={styles['application']} aria-labelledby={heading}>
      <header className={styles['heading']}>
        {/* Over the title, as on the form's view: the heading is a row, for the form's fit. */}
        <div className={styles['named']}>
          {/* "Applying" only while it is: once over, or never started, it's the page again. */}
          <span className={styles['eyebrow']}>
            {overJob(busy ? 'Applying' : 'On this page', company)}
          </span>
          <h1 id={heading} ref={name} tabIndex={-1} className={styles['title']}>
            {jobNamed(title, company) || 'This application'}
          </h1>
        </div>
      </header>
      {/* Where the run is, and a failure's code close under it (DESIGN 7). The status is always
          there, so each change is heard. At the submit, or sent, it's a finish, with the stamp. */}
      <div className={own['said']}>
        <RunSaid said={agentFinishOf(state) ?? agentStatus(state)} className={styles['status']} />
        {state.is === 'failed' && state.said.code !== undefined && (
          <ErrorCode error={{ code: state.said.code }} step="form" site={where} />
        )}
      </div>
      {handOver !== undefined && (
        <OneForYou
          question={handOver.question}
          answers={handOver.back === undefined ? [handOver.go] : [handOver.go, handOver.back]}
          caption={handOver.caption}
          onAnswer={(answer) => {
            if (noAi !== undefined) onNoAi(answer === handOver.go ? 'their-ai' : 'myself', noAi);
            else if (answer !== handOver.go) onBack();
            else if (site !== undefined) onAllow(site);
            else onCarryOn();
          }}
        >
          {handOver.ask !== undefined && <AskedFields ask={handOver.ask} onShow={onShow} />}
        </OneForYou>
      )}
      {/* The page's lines written for an AI (DESIGN 6), as the form's view says them over its
          card: over the log, for the page the run read last. */}
      <WrittenForAnAI planted={planted} on="page" />
      {lines.length > 0 && (
        <div className={styles['log']}>
          <ActivityLog entries={lines} rise />
        </div>
      )}
    </article>
  );
  if (busy) return view;
  // Its way on once a run is over, after the view in the panel's footer (DESIGN 7): pinned, but
  // while a card asks, as the card has its own.
  return (
    <>
      {view}
      <PanelFooter pinned={handOver === undefined}>
        {state.is === 'no-ai' && (
          <Button variant="primary" onPress={onConnect}>
            Connect an AI
          </Button>
        )}
        {state.is === 'failed' && (
          <Button variant="primary" onPress={onAgain}>
            Try again
          </Button>
        )}
        <Button variant="secondary" onPress={onBack}>
          Back to the form
        </Button>
      </PanelFooter>
    </>
  );
}
