import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { sectionsOf, type RunPhase } from '../../engine/sections';
import { STRONG_FIT } from '../../jobs/fit/fit';
import { ActivityLog } from '../../ui/components/ActivityLog';
import { isLinkedIn } from '../../page/layer/layer';
import { formAway } from '../../boards/posting';
import { Button } from '../../ui/components/Button';
import { FitScore } from '../../ui/components/Progress';
import { ErrorState } from '../../ui/components/States';
import keptLine from '../../ui/components/tap-card.module.css';
import { WaitWords } from '../../ui/components/Waiting';
import { ERRORS, NAMED_ERRORS, named } from '../../errors/errors';
import { ErrorCode, Failure, ShownAt } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { clockTime } from '../clock';
import { narrate } from '../onboarding/narrate';
import { WrittenForAnAI } from '../WrittenForAnAI';
import { applyCaption, applyName } from './agent-words';
import { useExplainedBy } from './linkedin-use';
import type { Seen } from './application';

type Went = Extract<Seen, { is: 'application' }>['said'];
import { aheadOf } from './ahead';
import { FormCard } from './FormCard';
import { HowYouFit } from './HowYouFit';
import { KeptTick, OpenIt } from './JobSaved';
import { NoAiWarning } from './NoAiWarning';
import { ToldThem } from './ToldThem';
import { plantedOnForm } from './planted-on-form';
import { KeepTyped } from './KeepTyped';
import { KeptFor } from './KeptFor';
import { WhatGoesIn } from './WhatGoesIn';
import { withLeft, withTheirs } from './sections-left';
import type { ApplicationActions } from './application-actions';
import { cardNow, cardsFor } from './cards';
import {
  askedBy,
  emptiedWords,
  finishOf,
  leftFor,
  markedOf,
  quoted,
  statusOf,
  type RunState,
} from './run-words';
import { FormSections, JobHead } from './JobHead';
import { PanelFooter } from './PanelFooter';
import { READ_EASY_APPLY } from './JobHere';
import { RunSaid } from './RunSaid';
import { StillFilledIn } from './StillFilledIn';
import { FinishWeek } from './FinishWeek';
import { SENT_BY_THEM } from './finish-week';
import { useAsking } from './use-asking';
import styles from './application.module.css';

/**
 * What the panel says of a question that just went wrong: what happened, and what to do, with the
 * error's code. A file too big to pass on is held back by fillfree, as it means to: no code.
 */
function noticeOf(
  what: NonNullable<Went>['what'],
  asked: string,
): { words: string; code?: string } {
  switch (what) {
    case 'refused':
      return ERRORS.answerRefused;
    case 'unread':
      return named(NAMED_ERRORS.choicesUnread, asked);
    case 'unattached':
      return ERRORS.fileUnattached;
    case 'too-big':
      return {
        words: 'That file is too big for fillfree to pass on. Attach it on the page itself.',
      };
    case 'unchanged':
      return ERRORS.changeRefused;
    case 'unkept':
      return ERRORS.whyKept;
    case 'story-unkept':
      return ERRORS.storyUnkeptHere;
    case 'still-asked':
      return ERRORS.stillAsked;
    case 'choice-unkept':
      return ERRORS.noAiChoiceForgotten;
  }
}

const phaseOf = (run: RunState): RunPhase =>
  run.state === 'filling'
    ? 'filling'
    : run.state === 'stopped'
      ? 'stopped'
      : run.state === 'filled'
        ? 'finished'
        : 'ready';

/**
 * The side panel beside an application page (SPEC 4.7, DESIGN 8's second moment): what the page
 * is, where a run stands, and its one button, the way onboarding's practice
 * run showed it. After a run it asks what's left, a card a question (SPEC 2.3), each answer going
 * into the form; what a card can't take, and what the person skipped, is then listed by each
 * field's own question, so they can find it on the page. What fillfree did is under that. A page
 * fillfree can't read says why and what to do.
 */
export function ApplicationView({
  seen,
  ...actions
}: ApplicationActions & {
  seen: Exclude<Seen, { is: 'looking' | 'loading' | 'opened' | 'elsewhere' | 'ask' | 'allow' }>;
}) {
  if (seen.is === 'unread') {
    return (
      <ErrorState
        title="fillfree can’t read this page yet."
        action={{ label: 'Load it again', onPress: actions.onReload }}
      >
        Load it again and fillfree can read it. Anything typed into it will be cleared.
      </ErrorState>
    );
  }
  if (seen.is === 'failed') {
    return (
      <ErrorState
        title={ERRORS.pageUnread.words}
        action={{ label: 'Try again', onPress: actions.onAgain }}
        code={<ErrorCode error={ERRORS.pageUnread} step="form" />}
      >
        If it keeps happening, load the page again.
      </ErrorState>
    );
  }
  // The cards' errors report the page's site too: a card can't know where it's shown.
  const { site } = seen;
  return (
    <ShownAt.Provider value={{ step: 'form', ...(site === undefined ? {} : { site }) }}>
      <Run seen={seen} {...actions} />
    </ShownAt.Provider>
  );
}

function Run({
  seen,
  ...actions
}: ApplicationActions & { seen: Extract<Seen, { is: 'application' }> }) {
  const {
    tabId,
    title,
    job,
    company,
    site,
    steps,
    coming,
    proposed,
    run,
    filled,
    aside,
    said,
    opening,
    resumeKept,
    kept,
    typed,
    undoable,
    undone,
    emptied = 0,
    tookOut,
    changeable,
    noAi,
    told,
    agentMode,
    filledBefore,
    address,
    fit,
    changing,
    shared,
  } = seen;
  const {
    onFill,
    onApply,
    agentUse,
    onAgain,
    onGoToForm,
    onAddResume,
    onAskAgain,
    onUndo,
    onShow,
    onChange,
    onShareKept,
    onChooseNoAi,
    onChangeNoAi,
    saveJob,
    sentByHand,
    typedOffer,
    sends,
    onWriteDraft,
  } = actions;
  const heading = useId();
  const forYou = useId();
  // The form's own lines written for an AI, said over the card (SPEC 2.4).
  const planted = useMemo(() => plantedOnForm(steps), [steps]);
  const name = useRef<HTMLHeadingElement>(null);
  const rest = useRef<HTMLButtonElement>(null);
  // The button pressed goes as a run starts and ends, so focus goes to what took its place:
  // "Fill the rest" after a stop, and the page's name once a run has filled it, where what's
  // left follows. An answer to a card ends no run, and focus stays with the cards.
  const was = useRef(run.state);
  useEffect(() => {
    const before = was.current;
    was.current = run.state;
    if (run.state === 'stopped' && before !== 'stopped') rest.current?.focus();
    if (run.state === 'filled' && before === 'filling') {
      // From its top, wherever the run's log was followed to.
      scrollTo(0, 0);
      name.current?.focus({ preventScroll: true });
    }
  }, [run.state]);
  // An undo is seen from the view's top too, and its link goes as it's pressed, so focus goes to
  // the page's name: here from the agent's view as well, which gives way to this one.
  const undoing = run.state === 'undoing';
  useEffect(() => {
    if (!undoing) return;
    scrollTo(0, 0);
    name.current?.focus({ preventScroll: true });
  }, [undoing]);

  // What's left is the person's once fillfree has done what it can, or has nothing to do: a
  // card a question first, then the list of what's for the page.
  const asks = run.state === 'filled' || run.state === 'nothing';
  // An answer gone back to has the card until it's changed or kept: its question as it was asked.
  const again =
    changing === null
      ? undefined
      : cardsFor([changing.step], { resumeKept, form: steps, typed })[0];
  // A card that asks afresh offers what an earlier form was answered, where that was kept.
  const card = asks ? (again ?? cardNow(steps, aside, { resumeKept, kept, typed })) : undefined;
  const asked =
    again === undefined ? steps.find((step) => step.field.id === card?.id) : changing?.step;
  // The steps mark where the card asks, once it does, and what an undo has in hand. Before a run,
  // while it fills, or after a stop, what a run fills is "to come" in each section until it's done,
  // as what an undo has emptied is, and the rest the person's, as "What goes in" lists it.
  const sections = sectionsOf(
    steps,
    phaseOf(run),
    run.state === 'undoing' ? run.topic : asked?.topic,
    new Set(
      run.state === 'undoing'
        ? run.out
        : run.state === 'ready' || run.state === 'stopped' || run.state === 'filling'
          ? proposed.map(({ id }) => id)
          : [],
    ),
  );
  // While a card asks, or the next question is read, the head folds for it (DESIGN 7, "A question
  // gets the panel's room"), once the fill has been seen finished.
  const { held, asking, cameBack } = useAsking(
    asks && (card !== undefined || opening !== null),
    run.state === 'filling',
  );
  const left = asks && card === undefined && opening === null ? leftFor(steps) : [];
  const filledAll = card === undefined ? finishOf(run) : undefined;
  // Once "I sent it" has kept it so, the card says it went.
  const finish = filledAll !== undefined && sends?.sent === true ? SENT_BY_THEM : filledAll;
  const sentIt = sends?.onSent;
  // The view's way on, in its footer (DESIGN 7, "The panel's footer"): the fill, then the agent.
  const primary = run.state === 'ready' || run.state === 'stopped' || run.state === 'empty';
  // The agent goes on past what code knows, with the person's AI, and stops before the submit
  // (SPEC 4.9). A way beside the fill, never in place of it; not once a fill has left nothing
  // here, when a run could only stop at the submit.
  const applying =
    onApply !== undefined &&
    run.state !== 'filling' &&
    !undoing &&
    run.state !== 'empty' &&
    run.state !== 'unread' &&
    finish === undefined;
  // The line under the agent's button explains it until it's first pressed, on any form.
  const agentFirst = useExplainedBy(agentUse, address);
  const setAside = cardsFor(steps, { resumeKept, typed }).some(({ id }) => aside.includes(id));
  // The question a notice is about, in the form's words.
  const about = steps.find((step) => step.field.id === said?.id);
  const unread = about === undefined ? 'a list' : askedBy(about.field);
  // Once a card has been dealt with, the next takes focus; after the last, the page's name does.
  const [dealt, setDealt] = useState(false);
  const cardId = card?.id;
  // The next card's draft is written while this one's being answered, so it's there as it comes.
  const ahead = aheadOf(seen, cardId);
  useEffect(() => {
    if (ahead !== undefined) onWriteDraft(ahead, true);
  }, [ahead, onWriteDraft]);
  useEffect(() => {
    if (dealt && cardId === undefined) name.current?.focus();
  }, [dealt, cardId]);
  const entries = narrate(filled, clockTime);
  const undid = undone === null ? '' : emptiedWords(emptied, undone.length, tookOut);
  // A send by hand is said in the place of the line that there's no form; while it is, the job is
  // kept, so it isn't offered to save: kept at its form's address, it isn't found at this one.
  const sent = steps.length === 0 ? sentByHand : undefined;
  // On LinkedIn a form is Easy Apply's, there only once they open it, and fillfree looks for it
  // only for a moment after they ask: the line says to open it and ask again, with no promise.
  // No fields is also Easy Apply open on its review step, so the line is true of both.
  const easyApply =
    address !== undefined && URL.canParse(address) && isLinkedIn(new URL(address).hostname);
  // A board's posting whose form is a page of its own: the way there, in one press (DESIGN 7, "A
  // posting with its form elsewhere"), where the panel can open it.
  const formElsewhere =
    onGoToForm !== undefined && address !== undefined && formAway(address) !== undefined;
  const shownSections =
    run.state === 'filled'
      ? withLeft(sections)
      : run.state === 'ready' || run.state === 'stopped'
        ? withTheirs(sections)
        : sections;
  // Folded, the head has no room for the save, so it's with the other ways to do something about
  // the run, under what it did.
  const saves = sent === undefined ? saveJob : undefined;
  const saveUnder = asking ? saves?.('link') : undefined;
  const view = (
    <article className={styles['application']} aria-labelledby={heading} data-glide-rows>
      <JobHead
        id={heading}
        heading={name}
        doing="On this page"
        company={company}
        job={job}
        asking={asking}
        sections={shownSections}
        under={saves?.('pill')}
        fit={fit !== undefined && <FitScore score={fit.score} strong={fit.score >= STRONG_FIT} />}
      />
      {steps.length === 0 ? (
        <>
          {/* After a send by hand, the same line says it was kept (DESIGN 7, "Sent by hand"), so
              it's read out as it changes; it takes no focus, as the person is on the page. */}
          <p role="status" className={sent === undefined ? styles['status'] : keptLine['saved']}>
            {sent === undefined ? (
              coming === true ? (
                <WaitWords>Waiting for the form to load</WaitWords>
              ) : easyApply ? (
                'Nothing to fill here. Open Easy\u00a0Apply if it’s closed, then read it here.'
              ) : formElsewhere ? (
                'This page is the job’s posting. Its form is on a page of its own.'
              ) : (
                'No form on this page yet. Open the application itself and fillfree will read it.'
              )
            ) : (
              <>
                <KeptTick />
                {sent.was === 'none'
                  ? 'Added to your applications, at Applied.'
                  : 'Moved to Applied in your applications.'}
              </>
            )}
          </p>
          {sent === undefined && formElsewhere ? (
            <Button variant="primary" onPress={onGoToForm}>
              Go to the application
            </Button>
          ) : sent === undefined && coming === true ? null : sent === undefined ? (
            <Button variant="secondary" onPress={onAgain}>
              {easyApply ? READ_EASY_APPLY : 'Read the page again'}
            </Button>
          ) : (
            <div className={styles['open']}>
              <OpenIt id={sent.id} />
            </div>
          )}
          {/* What they typed on the page to questions fillfree left them, offered to keep once
              the form's sent (DESIGN 7, "Answers typed on the page"). "No thanks" takes the
              keyboard to the page's name, as after a card. */}
          {sent !== undefined && typedOffer !== undefined && typedOffer.offers.length > 0 && (
            <KeepTyped
              key={sent.id}
              offers={typedOffer.offers}
              onKeep={typedOffer.onKeep}
              onDrop={() => {
                typedOffer.onDrop();
                name.current?.focus();
              }}
            />
          )}
          {/* With no form to fill, what they're deciding is whether to apply. */}
          {sent === undefined && coming !== true && fit !== undefined && <HowYouFit fit={fit} />}
        </>
      ) : (
        <>
          {run.state === 'unread' ? (
            <Trouble error={ERRORS.profileUnread} step="form" site={site} onAgain={onAgain} />
          ) : (
            /* At a finish, what was done over what's theirs, with the stamp (DESIGN 7, "The
               finish"); not while a card is back to change an answer. */
            <RunSaid
              said={finish ?? statusOf(run)}
              marked={finish === undefined ? markedOf(run) : undefined}
              className={styles['status']}
              heard={asking}
            >
              <FinishWeek
                week={sends?.week}
                onSent={
                  sentIt === undefined
                    ? undefined
                    : () => {
                        // The pill goes as it's pressed, so focus goes to the page's name, and the
                        // card's line says it went.
                        sentIt();
                        name.current?.focus();
                      }
                }
              />
            </RunSaid>
          )}
          {/* Where a run is, so only where there's one to follow (DESIGN 6: progress goes with a
              status line about it): not for a form fillfree has nothing to put in. */}
          {run.state !== 'empty' && run.state !== 'unread' && run.state !== 'nothing' && (
            <FormSections sections={shownSections} asking={asking} cameBack={cameBack} />
          )}
          {said !== null && (
            <Failure
              error={noticeOf(said.what, quoted(unread))}
              role="status"
              className={styles['refused']}
              step="form"
              site={site}
            />
          )}
          {/* The employer asks for no AI (DESIGN 6): about the whole application, so over the
              card, and before anything their AI would write. */}
          {noAi !== null && (
            <NoAiWarning
              noAi={noAi}
              onChoose={(choice) => void onChooseNoAi(choice)}
              onChange={onChangeNoAi}
            />
          )}
          {/* What they told this company before (DESIGN 6): a fact about the whole application,
              so over the card, after the employer's rule. Closed again at each application. */}
          {told !== null && (
            <ToldThem key={`${String(tabId)} ${title}`} told={told} now={new Date()} />
          )}
          {/* Lines in the form's own words written for an AI (DESIGN 6): about the whole page, so
              over the card too, after what they told them. */}
          <WrittenForAnAI planted={planted} on="page" />
          <FormCard
            seen={seen}
            card={held ? undefined : card}
            again={again}
            asked={asked}
            dealt={dealt}
            onDealt={() => {
              setDealt(true);
            }}
            onLeave={() => {
              name.current?.focus();
            }}
            {...actions}
          />
          {left.length > 0 && (
            <section className={styles['left']} aria-labelledby={forYou}>
              <h2 id={forYou} className={styles['leftTitle']}>
                Still to do on the page
              </h2>
              <ul className={styles['leftList']}>
                {left.map(({ id, label, why, code }) => (
                  <li key={id} className={styles['leftItem']}>
                    <span className={styles['question']}>{label}</span>
                    <span className={styles['why']}>{why}</span>
                    {code !== undefined && <ErrorCode error={{ code }} step="form" site={site} />}
                  </li>
                ))}
              </ul>
              {setAside && (
                <Button variant="secondary" onPress={onAskAgain}>
                  Ask me again
                </Button>
              )}
            </section>
          )}
          {/* What an undo did, once it's over: how much it emptied, then what's left to change by
              hand. */}
          {undid !== '' && (
            <p aria-live="polite" className={styles['reading']}>
              {undid}
            </p>
          )}
          {undone !== null && undone.length > 0 && (
            <StillFilledIn
              left={undone}
              {...(site === undefined ? {} : { site })}
              onShow={onShow}
            />
          )}
          {(entries.length > 0 || shared !== undefined || saveUnder !== undefined) && (
            <div className={styles['log']} data-glide="log">
              {entries.length > 0 && (
                <ActivityLog
                  entries={entries}
                  rise
                  folded={card !== undefined}
                  follow={run.state === 'filling'}
                />
              )}
              {shared !== undefined && (
                <KeptFor
                  shared={shared}
                  onShare={(every) => {
                    void onShareKept(every);
                  }}
                />
              )}
              {/* With what it did, the ways to take it back (SPEC 5: "can stop or undo it"): the
                  run's fill, and the last answer given on a card. Side by side with room between,
                  and one under the other where the panel is too narrow for both. */}
              <div className={styles['takeBack']}>
                {undoable && (run.state === 'filled' || run.state === 'stopped') && (
                  <Button
                    variant="link"
                    onPress={() => {
                      void onUndo();
                    }}
                  >
                    Undo the fill
                  </Button>
                )}
                {/* A wrong press on a card is put right from here: the question comes back. */}
                {changeable && changing === null && asks && (
                  <Button
                    variant="link"
                    onPress={() => {
                      setDealt(true);
                      onChange();
                    }}
                  >
                    Change my last answer
                  </Button>
                )}
                {saveUnder}
              </div>
            </div>
          )}
          {/* Its details, opened at their press, fold again at another application. */}
          {(run.state === 'ready' || run.state === 'stopped') && (
            <WhatGoesIn
              key={`goes in ${String(tabId)} ${title}`}
              rows={proposed}
              fold={filledBefore}
            />
          )}
        </>
      )}
    </article>
  );
  if (steps.length === 0 || !(primary || applying)) return view;
  // After the view, not in it: across the panel's body to its edges, pinned while the view runs on
  // under it (DESIGN 7, "The panel's footer").
  return (
    <>
      {view}
      <PanelFooter pinned={card === undefined}>
        {run.state === 'ready' && (
          <Button variant="primary" onPress={onFill}>
            Fill it
          </Button>
        )}
        {run.state === 'stopped' && (
          <Button variant="primary" onPress={onFill} ref={rest}>
            Fill the rest
          </Button>
        )}
        {run.state === 'empty' && (
          <Button variant="primary" onPress={onAddResume}>
            Add your resume
          </Button>
        )}
        {applying && (
          <div className={styles['apply']}>
            <Button
              variant="secondary"
              onPress={() => {
                agentFirst.used();
                onApply();
              }}
            >
              {applyName(agentMode, address)}
            </Button>
            {/* Until it's first pressed (DESIGN 7, "The agent's button, named for what it does"). */}
            {agentFirst.explain === true && (
              <p className={styles['applyCaption']}>{applyCaption(agentMode, address)}</p>
            )}
          </div>
        )}
      </PanelFooter>
    </>
  );
}
