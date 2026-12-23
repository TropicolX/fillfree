import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { sectionsOf, type RunPhase } from '../../engine/sections';
import { STRONG_FIT } from '../../jobs/fit/fit';
import { ActivityLog } from '../../ui/components/ActivityLog';
import { isLinkedIn } from '../../page/layer/layer';
import { formAway } from '../../boards/posting';
import { Button } from '../../ui/components/Button';
import { Paper } from '../../ui/components/Paper';
import { FitScore, Steps } from '../../ui/components/Progress';
import { ErrorState } from '../../ui/components/States';
import keptLine from '../../ui/components/tap-card.module.css';
import { ERRORS, NAMED_ERRORS, named } from '../../errors/errors';
import { ErrorCode, Failure, ShownAt } from '../../errors/Failure';
import { clockTime } from '../clock';
import { narrate } from '../onboarding/narrate';
import { WrittenForAnAI } from '../WrittenForAnAI';
import { applyCaption, applyName } from './agent-words';
import { useExplainedBy } from './linkedin-use';
import type { Seen } from './application';

type Went = Extract<Seen, { is: 'application' }>['said'];
import { AskCard } from './AskCard';
import { KeptTick, OpenIt } from './JobSaved';
import { StoryCard } from './StoryCard';
import { NoAiWarning } from './NoAiWarning';
import { ToldThem } from './ToldThem';
import { plantedOnForm } from './planted-on-form';
import { StoryOffer } from './StoryOffer';
import { KeepTyped } from './KeepTyped';
import { KeptFor } from './KeptFor';
import { longLineOf } from './tap-facts';
import { tapDraft } from './tapping';
import { boxesOf, leftLine } from './why-here';
import { TapCard } from './TapCard';
import { WhatGoesIn } from './WhatGoesIn';
import { withLeft, withTheirs } from './sections-left';
import type { ApplicationActions } from './application-actions';
import { cardNow, cardProblem, cardsFor } from './cards';
import { askedBy, finishOf, leftFor, markedOf, quoted, statusOf, type RunState } from './run-words';
import { jobNamed, overJob } from './job-named';
import { PanelFooter } from './PanelFooter';
import { READ_EASY_APPLY } from './AskHere';
import { RunSaid } from './RunSaid';
import { StillFilledIn } from './StillFilledIn';
import { FinishWeek } from './FinishWeek';
import { SENT_BY_THEM } from './finish-week';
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
  seen: Exclude<Seen, { is: 'looking' | 'elsewhere' | 'ask' | 'allow' }>;
}) {
  if (seen.is === 'unread') {
    return (
      <ErrorState
        title="fillfree can’t read this page yet."
        action={{ label: 'Load it again', onPress: actions.onReload }}
      >
        It was open before fillfree was installed or updated. Load it again and fillfree can read
        it. Anything typed into it will be cleared.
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
  seen: {
    tabId,
    title,
    company,
    site,
    steps,
    proposed,
    run,
    filled,
    aside,
    said,
    opening,
    resumeKept,
    kept,
    leftover,
    typed,
    found,
    undoable,
    undone,
    changeable,
    canTone,
    noAi,
    told,
    agentMode,
    filledBefore,
    address,
    fit,
    changing,
    story,
    tap,
    tellable,
    resumable,
    oneTaps,
    storyOffer,
    drafts,
    shared,
  },
  onFill,
  onApply,
  agentUse,
  onAgain,
  onGoToForm,
  onAddResume,
  onAnswer,
  onSkip,
  onAskAgain,
  onOpen,
  onAttach,
  onTick,
  onUntick,
  onSearch,
  onUndo,
  onShow,
  onChange,
  onKeep,
  onKeepStory,
  onCloseStory,
  onTypeStory,
  onTurnOffStory,
  onHearStory,
  onWriteDraft,
  onSwapDraft,
  onPickVersion,
  onNotQuite,
  onTone,
  onFillDraft,
  onUseTaps,
  onWriteTaps,
  onTypeTaps,
  onTurnOffTaps,
  onShareKept,
  onTell,
  onResume,
  onAnswerOneTap,
  onTypeOneTap,
  onReadSite,
  onSearchWeb,
  onKeepOffer,
  onDropOffer,
  onChooseNoAi,
  onChangeNoAi,
  speech,
  saveJob,
  sentByHand,
  typedOffer,
  sends,
}: ApplicationActions & { seen: Extract<Seen, { is: 'application' }> }) {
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
    if (run.state === 'filled' && before === 'filling') name.current?.focus();
  }, [run.state]);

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
  // The steps mark where the card asks, once it does. Before a run, while it fills, or after a
  // stop, what a run fills is "to come" in each section until it's done, and the rest the
  // person's, as "What goes in" lists it.
  const sections = sectionsOf(
    steps,
    phaseOf(run),
    asked?.topic,
    new Set(
      run.state === 'ready' || run.state === 'stopped' || run.state === 'filling'
        ? proposed.map(({ id }) => id)
        : [],
    ),
  );
  // The question that gets the story card asks for a story first (SPEC 4.14). Once it's closed,
  // the question's own card offers what they told it, to use or change.
  const forStory = again === undefined && card !== undefined && story?.id === card.id;
  const telling = forStory && !story.closed;
  // A how-you-work question asks with its tap card first, until it's closed (SPEC 4.14).
  const tapping = again === undefined && card !== undefined && tap?.id === card.id && !tap.closed;
  // A story or tap card is a card of its own, and the question's card that follows it another.
  const cardKey =
    card === undefined
      ? undefined
      : telling
        ? `story ${card.id}`
        : tapping
          ? `taps ${card.id}`
          : card.id;
  // The card that comes as a fill ends rises once the steps' rings have grown to their shares,
  // so the fill is seen finished before its question comes (DESIGN 7, "The rows stay while a card
  // asks"). Only that one: once another takes its place, or it comes back later, none waits, the
  // cards after it coming as the one before goes.
  const [runWas, setRunWas] = useState(run.state);
  const [afterFill, setAfterFill] = useState<string | undefined>(undefined);
  if (runWas !== run.state) {
    setRunWas(run.state);
    setAfterFill(runWas === 'filling' ? cardKey : undefined);
  } else if (afterFill !== undefined && afterFill !== cardKey) setAfterFill(undefined);
  // The draft a question the bank covers offers in its box (DESIGN 6), written once its card
  // shows, and the story card's payoff on its own question. Not where an earlier form's answer to
  // it is offered, which is theirs word for word.
  const drafted =
    card !== undefined && card.last === undefined
      ? drafts.find(({ id }) => id === card.id)
      : undefined;
  const offered =
    forStory && story.closed && story.told !== '' && drafted === undefined
      ? { ...card, last: { words: story.told, from: 'story' as const } }
      : card;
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
    run.state !== 'empty' &&
    finish === undefined;
  // The line under the agent's button explains it until it's first pressed, on any form.
  const agentFirst = useExplainedBy(agentUse, address);
  const setAside = cardsFor(steps, { resumeKept, typed }).some(({ id }) => aside.includes(id));
  // The question a notice is about, in the form's words.
  const about = steps.find((step) => step.field.id === said?.id);
  const unread = about === undefined ? 'a list' : askedBy(about.field);
  // Once a card has been dealt with, the next takes focus; after the last, the page's name does.
  const [dealt, setDealt] = useState(false);
  // The list the person asked to see the choices of, whose card they were looking at: one read
  // ahead of its card is the next question to them.
  const [shown, setShown] = useState<string | null>(null);
  const cardId = card?.id;
  useEffect(() => {
    if (dealt && cardId === undefined) name.current?.focus();
  }, [dealt, cardId]);
  const entries = narrate(filled, clockTime);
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
  const view = (
    <article className={styles['application']} aria-labelledby={heading}>
      <header className={styles['heading']}>
        <div className={styles['named']}>
          {/* The job, with the company over it, where it's known, and not in it again. */}
          <span className={styles['eyebrow']}>{overJob('On this page', company)}</span>
          <h1 id={heading} ref={name} tabIndex={-1} className={styles['title']}>
            {jobNamed(title, company) || 'This application'}
          </h1>
          {saveJob !== undefined && sent === undefined && (
            <div className={styles['save']}>{saveJob}</div>
          )}
        </div>
        {fit !== undefined && <FitScore score={fit} strong={fit >= STRONG_FIT} />}
      </header>
      {steps.length === 0 ? (
        <>
          {/* After a send by hand, the same line says it was kept (DESIGN 7, "Sent by hand"), so
              it's read out as it changes; it takes no focus, as the person is on the page. */}
          <p role="status" className={sent === undefined ? styles['status'] : keptLine['saved']}>
            {sent === undefined ? (
              easyApply ? (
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
          ) : sent === undefined ? (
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
        </>
      ) : (
        <>
          {/* At a finish, what was done over what's theirs, with the stamp (DESIGN 7, "The
              finish"); not while a card is back to change an answer. */}
          <RunSaid
            said={finish ?? statusOf(run)}
            marked={finish === undefined ? markedOf(run) : undefined}
            className={styles['status']}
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
          {/* Where a run is, so only where there's one to follow (DESIGN 6: progress goes with a
              status line about it): not for a form fillfree has nothing to put in. */}
          {run.state !== 'empty' && run.state !== 'nothing' && (
            <div className={styles['progress']}>
              {/* Each section's marker is its progress (DESIGN 7, "The form's steps carry its
                  progress"). Before a run, a section with fields only the person can answer says
                  how many; after a fill, one with anything left says how much, as the line over
                  them counts it. They stay while a card asks, its section the current one, so
                  each answer is seen counted (DESIGN 7, "The rows stay while a card asks"). */}
              <div className={styles['steps']}>
                <Steps
                  steps={
                    run.state === 'filled'
                      ? withLeft(sections)
                      : run.state === 'ready' || run.state === 'stopped'
                        ? withTheirs(sections)
                        : sections
                  }
                  pop
                  label="The form’s sections"
                />
              </div>
            </div>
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
          {/* A list is read before its card is shown: the card arrives with its choices, or the
              question stays on the page. Said as it happens, and not as a status of the run. */}
          {opening !== null && (
            <p aria-live="polite" className={styles['reading']}>
              {opening === shown ? 'Reading its choices…' : 'Reading the next question…'}
            </p>
          )}
          {opening === null && card !== undefined && asked !== undefined && (
            <Paper key={cardKey} stagger={cardKey === afterFill ? 5 : undefined}>
              {tapping ? (
                <TapCard
                  kind={tap.kind}
                  question={card.question}
                  asks={tap.asks}
                  lineLabel={tap.lineLabel}
                  {...(tap.line === undefined ? {} : { startLine: tap.line })}
                  {...(tap.emptyWords === undefined ? {} : { emptyWords: tap.emptyWords })}
                  longLine={longLineOf(tap.kind, tap.offered, tap.asks)}
                  write={(tapped, line, said) => tapDraft(tap, tapped, line, said)}
                  writeByAi={tap.byAi === true ? onWriteTaps : undefined}
                  parts={tap.parts === undefined ? [] : boxesOf(tap.parts)}
                  leftOut={(tapped, line, said) =>
                    tap.parts === undefined ? '' : leftLine(tap.parts, tapped, line, said)
                  }
                  hooks={tap.hooks}
                  planted={tap.planted}
                  site={tap.site}
                  onSite={onReadSite}
                  search={tap.search}
                  onSearch={onSearchWeb}
                  takeFocus={dealt}
                  onUse={(given) => {
                    setDealt(true);
                    void onUseTaps(given);
                  }}
                  onType={() => {
                    setDealt(true);
                    onTypeTaps();
                  }}
                  onNotAsked={() => {
                    setDealt(true);
                    void onTurnOffTaps();
                  }}
                  speech={speech}
                />
              ) : telling ? (
                <StoryCard
                  question={card.question}
                  sparks={story.sparks}
                  wheres={story.wheres}
                  known={story.known}
                  takeFocus={dealt}
                  {...(story.canHear ? { hear: onHearStory } : {})}
                  onKeep={onKeepStory}
                  onClose={() => {
                    setDealt(true);
                    onCloseStory();
                  }}
                  onType={() => {
                    setDealt(true);
                    onTypeStory();
                  }}
                  onNotAsked={() => {
                    setDealt(true);
                    void onTurnOffStory();
                  }}
                  speech={speech}
                />
              ) : (
                <AskCard
                  speech={speech}
                  card={offered ?? card}
                  takeFocus={dealt}
                  problemWith={(words) => cardProblem(asked, words, leftover)}
                  draft={drafted}
                  onWriteDraft={() => {
                    onWriteDraft(card.id);
                  }}
                  onSwapDraft={(words) => {
                    onSwapDraft(card.id, words);
                  }}
                  tell={again === undefined ? tellable[card.id] : undefined}
                  onTell={() => {
                    setDealt(true);
                    onTell(card.id);
                  }}
                  resumable={again === undefined && resumable.includes(card.id)}
                  onResume={() => {
                    onResume(card.id);
                  }}
                  oneTap={
                    again === undefined ? oneTaps.find(({ id }) => id === card.id) : undefined
                  }
                  onAnswerOneTap={(answer) => onAnswerOneTap(card.id, answer)}
                  onTypeOneTap={() => {
                    onTypeOneTap(card.id);
                  }}
                  onPickVersion={(at) => {
                    onPickVersion(card.id, at);
                  }}
                  onNotQuite={(reason) => {
                    onNotQuite(card.id, reason);
                  }}
                  {...(canTone && (offered ?? card).tone !== undefined
                    ? { onTone: (words, signal) => onTone(offered ?? card, words, signal) }
                    : {})}
                  onAnswer={(answer) => {
                    setDealt(true);
                    return drafted !== undefined && typeof answer === 'string'
                      ? onFillDraft(card.id, answer)
                      : onAnswer(card.id, answer);
                  }}
                  onSkip={() => {
                    setDealt(true);
                    if (again === undefined) onSkip(card.id);
                    else onKeep();
                  }}
                  {...(again === undefined || changing === null ? {} : { given: changing.was })}
                  onOpen={() => {
                    setDealt(true);
                    setShown(card.id);
                    void onOpen(card.id);
                  }}
                  onAttach={(file) => {
                    setDealt(true);
                    return onAttach(card.id, file);
                  }}
                  onTick={(boxes) => {
                    setDealt(true);
                    return onTick(card.id, boxes);
                  }}
                  onUntick={() => {
                    setDealt(true);
                    return onUntick();
                  }}
                  onSearch={(words) => onSearch(card.id, words)}
                  {...(found?.id === card.id ? { found } : {})}
                />
              )}
            </Paper>
          )}
          {/* New facts in what they just wrote, offered to keep (DESIGN 6): under the card that
              came next, as it stops nothing. "No thanks" takes the block away, and with it
              the keyboard, which goes to the page's name, as after a card. */}
          {storyOffer !== null && (
            <StoryOffer
              facts={storyOffer.facts}
              state={storyOffer.state}
              onKeep={() => void onKeepOffer()}
              onDrop={() => {
                onDropOffer();
                name.current?.focus();
              }}
            />
          )}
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
          {/* What an undo did, said as it happens: all out, or what's left to change by hand. */}
          {undone !== null &&
            (undone[0] === undefined ? (
              <p aria-live="polite" className={styles['reading']}>
                Took out what fillfree filled. What you changed or answered yourself is as it was.
              </p>
            ) : (
              <StillFilledIn
                left={undone}
                {...(site === undefined ? {} : { site })}
                onShow={onShow}
              />
            ))}
          {(entries.length > 0 || shared !== undefined) && (
            <div className={styles['log']}>
              <ActivityLog entries={entries} rise folded={card !== undefined} />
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
