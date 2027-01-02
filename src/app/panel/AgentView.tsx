import { useEffect, useId, useRef, useState } from 'react';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import type { Step } from '../../engine/plan';
import { stepsLeft } from '../../engine/run';
import { sectionsOf } from '../../engine/sections';
import { ActivityLog } from '../../ui/components/ActivityLog';
import { Button } from '../../ui/components/Button';
import { OneForYou } from '../../ui/components/OneForYou';
import { ErrorCode } from '../../errors/Failure';
import { WrittenForAnAI } from '../WrittenForAnAI';
import type { AgentShown } from './agent-panel';
import type { AgentState } from './agent-run';
import { agentFinishOf, agentStatus, askedHereStatus, handOverOf } from './agent-words';
import type { ApplicationActions } from './application-actions';
import { canKeepFilling } from './at-the-submit';
import { cardNow } from './cards';
import { FormCard } from './FormCard';
import type { Applying } from './seen';
import { AskedFields } from './AskedFields';
import { ConnectHere, type Connecting } from './ConnectHere';
import { PanelFooter } from './PanelFooter';
import { FormSections, JobHead } from './JobHead';
import { RunSaid } from './RunSaid';
import { FinishWeek } from './FinishWeek';
import { SENT_BY_THEM, useFocusOnceSent, type FinishSends } from './finish-week';
import { withLeft } from './sections-left';
import { useAsking } from './use-asking';
import styles from './application.module.css';
import own from './agent-view.module.css';

/**
 * The form's sections at a run's state, from its press on (DESIGN 7, "The run shows the form's rows
 * from the press"): while it works, each as far as it's filled, the one with the field in hand the
 * current one, and what's left the run's to fill, whoever's it was before; once it's over, as the
 * run left them, each with how much is left, and the one a card asks in current. None with no AI to
 * go on with: nothing went in, and what there is to do is connect one.
 */
function sectionsIn(state: AgentState, steps: readonly Step[], asked: Step | undefined) {
  if (steps.length === 0 || state.is === 'no-ai') return undefined;
  const itsOwn = new Set(steps.map(({ field }) => field.id));
  if (state.is === 'ended' || state.is === 'failed') {
    const phase = agentFinishOf(state) === undefined ? 'stopped' : 'finished';
    return withLeft(sectionsOf(steps, phase, asked?.topic));
  }
  const acting = state.is === 'working' ? state.acting : undefined;
  const inHand = steps.find(({ field }) => field.id === acting);
  return sectionsOf(steps, 'filling', inHand?.topic, itsOwn);
}

/**
 * The auto-apply agent's run on the application beside the panel (DESIGN 8's fourth
 * moment): the application it's applying to, where the run is in a sentence, and what it has
 * done as it goes, newest last, with the one under way marked "Now", over the form's sections, each
 * filling as its fields go in (DESIGN 7, "The run shows the form's rows from the press"). The
 * panel's header holds the stop while it works. Once it's over, what a fill's view shows (DESIGN 7,
 * "The agent's run has a fill's ways back"): the sections as the run left them, the log folded to
 * its last line, and "Undo the fill"; then the ways on: back to the form, and where the AI was the trouble,
 * trying again or connecting one. Where it stopped for questions on the form the panel holds, it
 * asks them on the form's own cards, one at a time, before its card to go on (DESIGN 6, "The
 * agent's stop for the person's answers").
 */
export function AgentView({
  shown: { state, title, job, site: where, company, every },
  onBack,
  onAgain,
  connecting,
  onCarryOn,
  onAllow,
  onNoAi,
  onShow,
  steps,
  onUndo,
  sends,
  form,
}: {
  shown: AgentShown;
  onBack: () => void;
  onAgain: () => void;
  /** What an AI is connected with here, where the run had none to go on with. */
  connecting?: Connecting | undefined;
  /**
   * Goes on where the run stopped for the person, with their OK on a step it stopped before; with
   * `every`, once it's ready to send, with the fields left empty as the form can do without them.
   */
  onCarryOn: (every?: true) => void;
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
  /** The run's form as the panel last read it, with what the run has filled since, for its sections. */
  steps?: readonly Step[];
  /** Takes out what the runs put into the page, where anything went in (`AgentPanel.put`). */
  onUndo?: () => void;
  /**
   * The week on the finish card, and "I sent it" where the run's page has an application not yet
   * sent (DESIGN 7, "The finish").
   */
  sends?: FinishSends | undefined;
  /**
   * The form beside the panel and what its cards do, where the panel holds it for the questions
   * the run stopped on (`Applying.held`): they're asked there on its own cards.
   */
  form?: { seen: Applying; actions: ApplicationActions } | undefined;
}) {
  const heading = useId();
  const name = useRef<HTMLHeadingElement>(null);
  useFocusOnceSent(sends?.sent === true, name);
  const busy = state.is === 'starting' || state.is === 'working';
  // As the run ends, focus goes to the application's name, where how it ended follows, as it
  // does when a fill ends: from the view's top, wherever the run's log was followed to.
  const was = useRef(busy);
  useEffect(() => {
    if (was.current && !busy) {
      scrollTo(0, 0);
      name.current?.focus({ preventScroll: true });
    }
    was.current = busy;
  }, [busy]);
  // Where they said no to a site, the card they answered from goes, and focus with it to the name.
  const notAllowed = state.is === 'ended' && state.ending.why === 'not-allowed';
  useEffect(() => {
    if (notAllowed) name.current?.focus();
  }, [notAllowed]);
  const lines = 'lines' in state ? state.lines : [];
  const planted = 'lines' in state ? (state.planted ?? []) : [];
  // The questions it stopped on, asked on the form's own cards where the panel holds its form and
  // has read them there: else they're listed, to find on the page.
  const stoppedOn =
    state.is === 'ended' && state.ending.why === 'asked' && 'fields' in state.ending.ask
      ? state.ending.ask.fields
      : [];
  const held = form?.seen.held;
  const left = form === undefined ? [] : stepsLeft(form.seen.steps).map(({ field }) => field.id);
  const read = form?.seen.steps.some(({ field }) => held?.includes(field.id)) === true;
  const here = form !== undefined && held !== undefined && read && stoppedOn.length > 0;
  // Beside that form while the panel reads it afresh, before it holds it: nothing to press yet,
  // as a press on the read before the stop would be undone as the new one lands. Nor while it's
  // read again after the last of them, before the run's end is said.
  const closing = state.is === 'ended' && state.closing === true;
  const reading = closing || (form !== undefined && held === undefined && stoppedOn.length > 0);
  const card = here
    ? cardNow(form.seen.steps, form.seen.aside, {
        resumeKept: form.seen.resumeKept,
        kept: form.seen.kept,
        typed: form.seen.typed,
        only: held,
      })
    : undefined;
  const asked = form?.seen.steps.find((step) => step.field.id === card?.id);
  const asking = here && (card !== undefined || form.seen.opening !== null);
  // Once a card has been dealt with, the next takes focus; after the last, the page's name does.
  // Each stop starts afresh: its first card comes as the run ends, where focus goes to the name.
  const [dealt, setDealt] = useState(false);
  if (busy && dealt) setDealt(false);
  const cardId = card?.id;
  useEffect(() => {
    if (dealt && cardId === undefined) name.current?.focus();
  }, [dealt, cardId]);
  // The questions shown on a card at this stop. Only those leave the page's list once answered:
  // one the read finds holding a value already, or locked, gets no card and stays listed.
  const stopAsk =
    state.is === 'ended' && state.ending.why === 'asked' ? state.ending.ask : undefined;
  const [carded, setCarded] = useState<{ ask: typeof stopAsk; ids: readonly string[] }>({
    ask: undefined,
    ids: [],
  });
  const cardedHere = carded.ask === stopAsk ? carded.ids : [];
  if (stopAsk !== undefined && card !== undefined && !cardedHere.includes(card.id)) {
    setCarded({ ask: stopAsk, ids: [...cardedHere, card.id] });
  }
  // What only the person can do, asked on the card, with the way on and the way back: after the
  // cards, the questions still for the page alone (skipped, refused, or not asked on a card).
  const forPage = here
    ? stoppedOn.filter(({ id }) => !cardedHere.includes(id) || left.includes(id))
    : undefined;
  const handOver = reading ? undefined : handOverOf(state, forPage);
  // The head folds while a card asks, the form's or its own, once the run has been seen stopped, as
  // it does after a fill (DESIGN 7, "A question gets the panel's room").
  const {
    held: waits,
    asking: folded,
    cameBack,
  } = useAsking(asking || handOver !== undefined, busy);
  // Its own card asks to go on, or for something on the page: the line, shown then, says which.
  const heard = folded && asking;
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
  const over = state.is === 'ended' || state.is === 'failed';
  const sections = steps && sectionsIn(state, steps, asked);
  // At the submit, or sent (DESIGN 7, "The finish"). Once "I sent it" has kept it so, the card
  // says it went; not offered once the page has said so, as it's sent and the week moved with it.
  const ended = agentFinishOf(state);
  const pageSent = state.is === 'ended' && state.ending.why === 'sent';
  const finish = ended !== undefined && !pageSent && sends?.sent === true ? SENT_BY_THEM : ended;
  const sentIt = pageSent ? undefined : sends?.onSent;
  const more = sends?.sent !== true && canKeepFilling({ state, every }, steps ?? []);
  const view = (
    <article
      className={styles['application']}
      aria-labelledby={heading}
      data-glide-rows
      data-depth={1}
    >
      <JobHead
        id={heading}
        heading={name}
        // "Applying" only while it is: once over, or never started, it's the page again.
        doing={busy ? 'Applying' : 'On this page'}
        company={company}
        job={job ?? title}
        asking={folded}
        sections={sections}
      />
      {/* Where the run is, and a failure's code close under it (DESIGN 7). The status is always
          there, so each change is heard. At the submit, or sent, it's a finish, with the stamp. */}
      <div className={heard ? own['heard'] : own['said']}>
        <RunSaid
          said={
            finish ??
            (here || reading
              ? askedHereStatus(state, asking || reading ? undefined : forPage)
              : undefined) ??
            agentStatus(state)
          }
          className={styles['status']}
          heard={heard}
        >
          <FinishWeek
            week={sends?.week}
            onSent={sentIt}
            sending={sends?.sending === true}
            unsent={sends?.unsent === true}
          />
        </RunSaid>
        {state.is === 'failed' && state.said.code !== undefined && (
          <ErrorCode error={{ code: state.said.code }} step="form" site={where} />
        )}
      </div>
      {sections !== undefined && (
        <FormSections sections={sections} asking={folded} cameBack={cameBack} />
      )}
      {(here || form?.seen.storyOffer) && (
        <FormCard
          seen={form.seen}
          card={waits ? undefined : card}
          again={undefined}
          asked={asked}
          dealt={dealt}
          onDealt={() => {
            setDealt(true);
          }}
          onLeave={() => {
            name.current?.focus();
          }}
          {...form.actions}
        />
      )}
      {handOver !== undefined && !asking && !waits && (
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
        <div className={styles['log']} data-glide="log">
          {/* Folded to its last line once over, as what's next matters more than each step. */}
          <ActivityLog entries={lines} rise folded={over} follow={busy} />
          {/* With what it did, the way to take it back, as after a fill (SPEC 5: "can stop or undo
              it"). */}
          {over && onUndo !== undefined && (
            <div className={styles['takeBack']}>
              <Button variant="link" onPress={onUndo}>
                Undo the fill
              </Button>
            </div>
          )}
        </div>
      )}
    </article>
  );
  if (busy) return view;
  if (state.is === 'no-ai' && connecting !== undefined) {
    return (
      <>
        {view}
        <ConnectHere
          why={state.why}
          connecting={connecting}
          onConnected={onAgain}
          onWithout={onBack}
        />
      </>
    );
  }
  // Its way on once a run is over, after the view in the panel's footer (DESIGN 7): pinned, but
  // while a card asks, as the card has its own.
  return (
    <>
      {view}
      <PanelFooter pinned={handOver === undefined && !reading}>
        {state.is === 'failed' && (
          <Button variant="primary" onPress={onAgain}>
            Try again
          </Button>
        )}
        {more && (
          <Button
            variant="secondary"
            onPress={() => {
              onCarryOn(true);
            }}
          >
            Keep filling
          </Button>
        )}
        <Button variant="secondary" onPress={onBack}>
          Back to the form
        </Button>
      </PanelFooter>
    </>
  );
}
