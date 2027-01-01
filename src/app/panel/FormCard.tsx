import { useEffect, useState } from 'react';
import type { Step } from '../../engine/plan';
import { Paper } from '../../ui/components/Paper';
import { aheadOf } from './ahead';
import type { Seen } from './application';
import type { ApplicationActions } from './application-actions';
import { AskCard } from './AskCard';
import { cardProblem, type Card } from './cards';
import { StoryOffer } from './StoryOffer';
import { TapCard } from './TapCard';
import { longLineOf } from './tap-facts';
import { tapDraft } from './tapping';
import { ThreeTaps } from './ThreeTaps';
import { boxesOf, leftLine } from './why-here';
import styles from './application.module.css';

/**
 * The question a form leaves for the person, asked on its card in the panel (SPEC 2.3's "one for
 * you" cards, DESIGN 6): the story card or the tap card first where the question gets one, then
 * its own card, with a list's choices read on the page before it comes; and under it, the new
 * facts in what they just wrote, offered to keep. Which question is asked, and when, is the
 * view's: this is how it's asked.
 */
export function FormCard({
  seen,
  card,
  again,
  asked,
  dealt,
  onDealt,
  onLeave,
  onAnswer,
  onSkip,
  onOpen,
  onAttach,
  onTick,
  onUntick,
  onSearch,
  onKeep,
  onTellStory,
  onHoldStory,
  onSkipStory,
  onTypeStory,
  onTurnOffStory,
  onWriteDraft,
  onSwapDraft,
  onNotQuite,
  onTone,
  onFillDraft,
  onUseTaps,
  onWriteTaps,
  onTypeTaps,
  onTurnOffTaps,
  onTell,
  onResume,
  onAnswerOneTap,
  onTypeOneTap,
  onReadCard,
  onWriteTapped,
  onUntap,
  onReadSite,
  onSearchWeb,
  onKeepOffer,
  onDropOffer,
  speech,
}: ApplicationActions & {
  seen: Extract<Seen, { is: 'application' }>;
  /** The question asked now, as its card asks it: none where there's none to ask. */
  card: Card | undefined;
  /** Where the card is back to change an answer, the card as it was asked: `card` is it then. */
  again: Card | undefined;
  /** The step the card asks for. */
  asked: Step | undefined;
  /** Whether the card before was just dealt with, so this one's question takes focus. */
  dealt: boolean;
  /** Says a card was dealt with: answered, skipped, kept or moved on from. */
  onDealt: () => void;
  /** Takes the keyboard on, where the offer to keep new facts goes at "No thanks". */
  onLeave: () => void;
}) {
  const {
    tabId,
    title,
    opening,
    leftover,
    found,
    canTone,
    changing,
    story,
    tap,
    tellable,
    resumable,
    oneTaps,
    ownTaps,
    storyOffer,
    drafts,
  } = seen;
  // The next card's draft is written while this one's being answered, so it's there as it comes.
  const ahead = aheadOf(seen, card?.id);
  useEffect(() => {
    if (ahead !== undefined) onWriteDraft(ahead, true);
  }, [ahead, onWriteDraft]);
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
        ? // Another application's is another story, where its question has the same place.
          `story ${String(tabId)} ${title} ${card.id}`
        : tapping
          ? `taps ${card.id}`
          : card.id;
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
  // The list the person asked to see the choices of, whose card they were looking at: one read
  // ahead of its card is the next question to them.
  const [shown, setShown] = useState<string | null>(null);
  return (
    <>
      {/* A list is read before its card is shown: the card arrives with its choices, or the
          question stays on the page. Said as it happens, and not as a status of the run. */}
      {opening !== null && (
        <p aria-live="polite" className={styles['reading']}>
          {opening === shown ? 'Reading its choices…' : 'Reading the next question…'}
        </p>
      )}
      {opening === null && card !== undefined && asked !== undefined && (
        <Paper key={cardKey}>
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
                onDealt();
                void onUseTaps(given);
              }}
              onType={() => {
                onDealt();
                onTypeTaps();
              }}
              onNotAsked={() => {
                onDealt();
                void onTurnOffTaps();
              }}
              speech={speech}
            />
          ) : telling ? (
            <ThreeTaps
              question={card.question}
              places={story.wheres}
              begun={story.begun()}
              onBegun={onHoldStory}
              choicesAt={story.choicesAt}
              theirs={story.theirs}
              writes={story.writes}
              takeFocus={dealt}
              onDone={(steps, where) => {
                onDealt();
                onTellStory(steps, where);
              }}
              onSkip={() => {
                onDealt();
                onSkipStory();
              }}
              onType={(steps, where) => {
                onDealt();
                onTypeStory(steps, where);
              }}
              onNotAsked={(steps, where) => {
                onDealt();
                void onTurnOffStory(steps, where);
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
                onDealt();
                onTell(card.id);
              }}
              resumable={again === undefined && resumable.includes(card.id)}
              onResume={() => {
                onResume(card.id);
              }}
              oneTap={again === undefined ? oneTaps.find(({ id }) => id === card.id) : undefined}
              onAnswerOneTap={(answer) => onAnswerOneTap(card.id, answer)}
              onTypeOneTap={() => {
                onTypeOneTap(card.id);
              }}
              ownTaps={again === undefined ? ownTaps[card.id] : undefined}
              onReadCard={() => {
                onReadCard(card.id);
              }}
              onWriteTapped={(tapped, words) => {
                onWriteTapped(card.id, tapped, words);
              }}
              onUntap={() => {
                onUntap(card.id);
              }}
              onNotQuite={(reason) => {
                onNotQuite(card.id, reason);
              }}
              {...(canTone && (offered ?? card).tone !== undefined
                ? { onTone: (words, signal) => onTone(offered ?? card, words, signal) }
                : {})}
              onAnswer={(answer) => {
                onDealt();
                return drafted !== undefined && typeof answer === 'string'
                  ? onFillDraft(card.id, answer)
                  : onAnswer(card.id, answer);
              }}
              onSkip={() => {
                onDealt();
                if (again === undefined) onSkip(card.id);
                else onKeep();
              }}
              {...(again === undefined || changing === null ? {} : { given: changing.was })}
              onOpen={() => {
                onDealt();
                setShown(card.id);
                void onOpen(card.id);
              }}
              onAttach={(file) => {
                onDealt();
                return onAttach(card.id, file);
              }}
              onTick={(boxes) => {
                onDealt();
                return onTick(card.id, boxes);
              }}
              onUntick={() => {
                onDealt();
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
            onLeave();
          }}
        />
      )}
    </>
  );
}
