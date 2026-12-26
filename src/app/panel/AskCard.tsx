import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, Failure, ShownAt } from '../../errors/Failure';
import type { FieldOption } from '../../page/snapshot/fields';
import { brokenBy, rulesOf } from '../../questions/rules';
import { Asked, ForYou } from '../../ui/components/Asked';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { useDraftLanding } from '../../ui/components/DraftLanding';
import { Field } from '../../ui/components/Field';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { pickTime } from '../../ui/components/moment';
import { stacked } from '../../ui/components/pill-choices';
import { Select } from '../../ui/components/Select';
import { AskSearch } from './AskSearch';
import { AskOneTap } from './AskOneTap';
import { AskTaps } from './AskTaps';
import { AskTicks, tickedIn } from './AskTicks';
import { AskTwo, learnedOf } from './AskTwo';
import { NotQuiteMe, TAUGHT } from './NotQuiteMe';
import { ANSWER_FIRST, PICK_FIRST, type Card } from './cards';
import { draftError, draftFrom, draftLine } from './draft-lines';
import { oneTapLine } from './one-tap-lines';
import { quoted } from './run-words';
import type { Draft, OneTap, OneTapAnswer, OwnTaps } from './seen';
import type { Checked } from '../../writing/checked';
import { isFromResume } from '../../writing/from-resume';
import { isFromTaps } from '../../writing/from-taps';
import type { NotQuite } from '../../writing/not-quite';
import { useOwnTaps } from './use-own-taps';
import { useTone, WRITE_FIRST } from './use-tone';
import styles from './ask-card.module.css';
import tapping from './ask-taps.module.css';

interface AskCardProps {
  card: Card;
  /** Whether the question takes focus as the card appears: the one before it was just dealt with. */
  takeFocus: boolean;
  /** Why the form can't take these words here, if it can't. */
  problemWith: (words: string) => string | undefined;
  /** Puts an answer into the form; over once the form has taken it, or hasn't. */
  onAnswer: (answer: string | FieldOption) => Promise<void>;
  /** Leaves the question to be answered on the page. */
  onSkip: () => void;
  /** Opens the question's list on the page to read its choices, where they aren't there yet. */
  onOpen: () => void;
  /** Puts a chosen file into the form's own file input; over once the form has it, or hasn't. */
  onAttach: (file: File) => Promise<void>;
  /** Ticks the question's box on the page, or the boxes named of its group. */
  onTick: (boxes?: readonly FieldOption[]) => Promise<void>;
  /** Unticks the tick gone back to, so its question is asked afresh. */
  onUntick: () => Promise<void>;
  /** Searches the question's box on the page for these words, where it lists what's typed. */
  onSearch: (words: string) => Promise<void>;
  /** What the last search of the question's box found, where it was searched. */
  found?: { words: string; options: readonly FieldOption[] };
  /**
   * What was answered, where this is an answer gone back to: the card says so, a box starts with
   * it, and its way out is to keep it (`onSkip`), not to skip.
   */
  given?: string;
  /**
   * Where the browser would hear the person, for saying an open answer rather than typing it
   * (SPEC 4.14's talking): only where the card asks for several lines. Left out where it can't.
   */
  speech?: Speech | undefined;
  /**
   * Where the answer bank covers the question, the draft its box offers (DESIGN 6, "A draft on the
   * question's card"): written once the card shows it, and theirs to change before it's filled in.
   */
  draft?: Draft | undefined;
  /** Asks for the draft to be written, as the card shows it waiting. */
  onWriteDraft?: () => void;
  /** "Use another story", with what's in the box as they left it. */
  onSwapDraft?: (words: string) => void;
  /**
   * The capture card the person can ask for on it (DESIGN 6, "Other ways to answer"): the story
   * card, by "Tell a story" ("Tell a new story" where the box has a story's words), or the tap
   * card, by "Ask me a few questions". Left out where the question can't have one.
   */
  tell?: 'story' | 'taps' | undefined;
  /** Opens the capture card `tell` names, in the card's place. */
  onTell?: () => void;
  /**
   * Whether a draft can be written from the resume for it (DESIGN 6, "Other ways to answer"), by
   * "Draft from my resume for now": offered while nothing from the bank, an earlier form or their
   * own typing is in the box.
   */
  resumable?: boolean;
  /** "Draft from my resume for now": its draft from the line of the resume that best answers it. */
  onResume?: () => void;
  /**
   * Where an entry of theirs would answer it but for one piece, that piece, asked in the box's
   * place until it's answered or they'd rather type (DESIGN 6, "One thing first").
   */
  oneTap?: OneTap | undefined;
  /** Keeps a tap on the one tap question: over once it's kept, or couldn't be. */
  onAnswerOneTap?: (answer: OneTapAnswer) => Promise<void>;
  /** "I'll type it myself" on the one tap question: the empty box in its place. */
  onTypeOneTap?: () => void;
  /**
   * What the card offers to tap over its box (DESIGN 6, "Taps on a question's own card"), from
   * their AI's reading of the question. Left out where it reads none, or gave none.
   */
  ownTaps?: OwnTaps | undefined;
  /** Has their AI read the question, as the card of an optional one shows. */
  onReadCard?: () => void;
  /** "Write it" under the taps, with those tapped and what's typed under them. */
  onWriteTapped?: (tapped: readonly string[], words: string) => void;
  /** "Change what I tapped" under the answer written from them. */
  onUntap?: () => void;
  /** "Use this one" under the first or the second of a draft's two versions. */
  onPickVersion?: (at: 0 | 1) => void;
  /** "Not quite me" on a draft their AI wrote, with the one reason they gave. */
  onNotQuite?: (reason: NotQuite) => void;
  /**
   * "Make it brief and positive" on a delicate question's card (DESIGN 6, "A tone for a delicate
   * question"): their words said again in its tone on their AI, as code takes them. Left out where
   * the card offers no tone, or their AI doesn't write.
   */
  onTone?: ((words: string, signal: AbortSignal) => Promise<Checked | undefined>) | undefined;
}

/** Under the box while their AI reads the question, before there's anything to tap. */
const READING = 'Working out what they’re after…';

/** A line with nothing in it, which keeps its height. */
const NBSP = '\u00a0';

/**
 * The line over a box holding their answer to a question an earlier form asked another way, as
 * their AI matched it: which question, for them to judge whether it answers this one (DESIGN 7,
 * "Earlier answers to a question asked another way").
 */
const askedLine = (asked: string) =>
  `Your answer to “${quoted(asked)}” is in the box. Change it, or fill it in as it is.`;

/**
 * One question a form leaves for the person, asked in the panel (SPEC 2.3; DESIGN 6's "One for
 * you" card): the form's own words, answered with its own choices as buttons, or from a list or
 * in a box where that's what it takes. The answer goes into the form at once, and the next
 * question takes the card's place. A list that keeps its choices off the page until it's opened
 * is asked too. Where nothing has been started on the page yet, its card offers to open it,
 * saying what that does there. Once something has, fillfree reads each list ahead of its card.
 * A file the form asks for is chosen on its card, and put into the form's own input. A box
 * the form wants ticked, or a group of them, is ticked from its card (`AskTicks`), and a box
 * that lists only what's typed into it is searched from its card (`AskSearch`).
 *
 * Each field's card starts afresh, by the field's ID and not by its words: a form can word two
 * fields alike ("Line 2" under a home address and under a mailing one), and what was typed for
 * the first must not be sitting in the second's box.
 */
export function AskCard(props: AskCardProps) {
  // A question gone back to is a card of its own, apart from the one that first asked it.
  return <Asking key={`${props.card.id}${props.given === undefined ? '' : ' again'}`} {...props} />;
}

/**
 * The card for one field. Its question is its heading and takes focus as the card arrives after
 * another, so a screen reader says it and the keyboard carries on from it (as "answer once" does
 * in setup).
 */
function Asking({
  card: { question, about, hint, why, ask, last },
  takeFocus,
  problemWith,
  onAnswer,
  onSkip,
  onOpen,
  onAttach,
  onTick,
  onUntick,
  onSearch,
  found,
  given,
  speech,
  draft: offered,
  onWriteDraft,
  onSwapDraft,
  tell,
  onTell,
  resumable = false,
  onResume,
  oneTap,
  onAnswerOneTap,
  onTypeOneTap,
  ownTaps,
  onReadCard,
  onWriteTapped,
  onUntap,
  onPickVersion,
  onNotQuite,
  onTone,
}: AskCardProps) {
  const title = useId();
  const box = useRef<HTMLDivElement>(null);
  const asked = useId();
  const moreId = useId();
  const asking = useRef<HTMLHeadingElement>(null);
  // A card gone back to has what was answered in its box, not a draft.
  const draft = given === undefined ? offered : undefined;
  // A draft waiting to be written is asked for as the card shows it, and goes in the box as it
  // comes: the box takes nothing typed until then, so nothing typed is lost to it.
  const writing = draft?.state === 'waiting' || draft?.state === 'writing';
  // Two versions to pick from stand in the box's place, and nothing is filled in until they pick.
  const two = draft?.state === 'two' ? draft.two : undefined;
  // One piece an entry lacks stands in the box's place too, where nothing else is offered there.
  const asksOne =
    given === undefined && draft === undefined && last === undefined ? oneTap : undefined;
  // A draft from the resume can end with none, its box as it was.
  const none = draft?.state === 'unanswered' || draft?.state === 'failed';
  const resumed = draft !== undefined && isFromResume(draft.from);
  // A story swapped back to brings back its box as they left it.
  const arrived = draft === undefined || writing || none ? undefined : (draft.box ?? draft.words);
  // What was answered last time, where fillfree kept it, is there to use: in the box, or picked
  // in the list. It goes into the form only once they press.
  const [words, setWords] = useState(given ?? last?.words ?? arrived ?? '');
  // What they can tap over the box, where nothing of theirs is in it already.
  const taps = useOwnTaps({
    own: ownTaps,
    asks:
      given === undefined &&
      last === undefined &&
      asksOne === undefined &&
      ask.with === 'words' &&
      ask.lines === 'several',
    draft,
    words,
    onRead: onReadCard,
  });
  // The box follows the draft as it comes, and empties as another story is swapped to, until
  // that story's draft does. One written from what they tapped leaves what they typed with the
  // taps in the box till it's there, and it's there again once they're back at the taps.
  const fromId = draft?.from.id;
  const [arrivedBefore, setArrivedBefore] = useState({ fromId, arrived, writing });
  // What their AI has just written is written into the box (DESIGN 6, "Written in"): not words
  // they've read already, as a version they picked and a story swapped back to are.
  const landing = useDraftLanding();
  const lands = ask.with === 'words' && ask.lines === 'several';
  if (arrived !== arrivedBefore.arrived || fromId !== arrivedBefore.fromId) {
    setArrivedBefore({ fromId, arrived, writing });
    if (arrived !== undefined) setWords(arrived);
    else if (draft === undefined && isFromTaps({ id: arrivedBefore.fromId ?? '' })) {
      setWords(taps.typed);
    } else if (fromId !== undefined && !taps.offered && arrivedBefore.fromId !== undefined) {
      setWords('');
    }
    const wrote = draft?.state === 'written' && draft.box === undefined && arrivedBefore.writing;
    if (wrote && lands) landing.start();
  }
  useEffect(() => {
    if (draft?.state === 'waiting') onWriteDraft?.();
  }, [draft?.state, onWriteDraft]);
  // Once they pick, or give a reason, the button they pressed has gone: the focus goes to the
  // box, where they'd change the version picked, or read what's written again.
  const reasoned = draft?.notQuite !== undefined;
  // So does a draft from the resume once it's written, or none came, as its link goes with the
  // focus it was pressed with; where the focus has gone elsewhere since, it stays there.
  const resuming = resumed && writing;
  // So does one written from what they tapped, and "Change what I tapped" goes to the taps.
  const { written: fromTapped, writing: writingTapped } = taps;
  const tapsBox = useRef<HTMLDivElement>(null);
  // A tap on a one tap question takes its pill with it: the focus goes to the next piece's first
  // pill, or, once the draft or the empty box is in its place, to the box. Not where it's gone
  // elsewhere since.
  const piece = asksOne === undefined ? undefined : JSON.stringify(asksOne.ask);
  const oneBox = useRef<HTMLDivElement>(null);
  const pressed = useRef({ two: false, reasoned, resuming, piece, fromTapped, writingTapped });
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    const was = pressed.current;
    if (was.piece !== undefined && piece !== undefined && piece !== was.piece && lost) {
      oneBox.current?.querySelector<HTMLElement>('button')?.focus();
    } else if (was.fromTapped && !fromTapped && lost && tapsBox.current !== null) {
      const chips = tapsBox.current;
      (
        chips.querySelector<HTMLElement>('button[aria-pressed="true"]') ??
        chips.querySelector<HTMLElement>('button')
      )?.focus();
    } else if (
      (was.two && draft?.state === 'written') ||
      (reasoned && !was.reasoned) ||
      (was.resuming && !resuming && draft?.state !== 'failed' && lost) ||
      (was.writingTapped && fromTapped && lost) ||
      (was.piece !== undefined && piece === undefined && lost)
    ) {
      box.current?.querySelector<HTMLElement>('textarea, input')?.focus();
    }
    pressed.current = {
      two: draft?.state === 'two',
      reasoned,
      resuming,
      piece,
      fromTapped,
      writingTapped,
    };
  }, [draft?.state, reasoned, resuming, piece, fromTapped, writingTapped]);
  // The rules a draft breaks, the question's and the hint's under it, said as they type and gone
  // once it keeps them: help, as only a limit the form itself holds stops what's filled in.
  const rules = useMemo(
    () =>
      rulesOf(
        `${question}\n${hint}`,
        ask.with === 'words' && ask.longest !== undefined ? { maxLength: ask.longest } : {},
      ),
    [question, hint, ask],
  );
  const broken = draft === undefined || writing || none ? undefined : brokenBy(words, rules)[0];
  const [picked, setPicked] = useState<string | null>(
    ask.with === 'list' && last?.choice !== undefined ? String(last.choice) : null,
  );
  // An answer to a question asked another way can come after the card does, once their AI has
  // matched the two: it goes in then, where nothing's typed or picked yet. Where something is,
  // that stays, and the card doesn't say the earlier answer is in the box.
  const [hadLast, setHadLast] = useState(last !== undefined);
  const [lastMissed, setLastMissed] = useState(false);
  if (last !== undefined && !hadLast) {
    setHadLast(true);
    if (given === undefined && draft === undefined && words === '') setWords(last.words);
    else setLastMissed(true);
    if (ask.with === 'list' && last.choice !== undefined && picked === null) {
      setPicked(String(last.choice));
    }
  }
  const [problem, setProblem] = useState<string>();
  // Nothing in the box, or nothing picked from the list.
  const nothing = ask.with === 'list' ? picked === null : words.trim() === '';
  // "Fill it in" pressed with nothing to fill in: said under the box till something's in it,
  // typed, picked, or put there by a draft or an earlier form's answer.
  const [early, setEarly] = useState(false);
  if (early && (!nothing || taps.chosen.length > 0)) setEarly(false);
  const focusBox = () => {
    box.current?.querySelector<HTMLElement>('textarea, input')?.focus();
  };
  const shown = useContext(ShownAt);
  const tone = useTone(onTone, {
    words,
    put: (said, byAi) => {
      setWords(said);
      setProblem(undefined);
      if (byAi && lands) landing.start();
    },
    empty: () => {
      setProblem(WRITE_FIRST);
      focusBox();
    },
  });
  // While their words are said again in a tone, the box keeps them and takes nothing typed.
  const toning = tone?.toning.is === 'writing';
  // While an answer is on its way into the form, the card takes no other.
  const [going, setGoing] = useState(false);
  useEffect(() => {
    if (takeFocus) asking.current?.focus();
  }, [takeFocus]);

  const sending = (sent: Promise<void>) => {
    setGoing(true);
    void sent.finally(() => {
      setGoing(false);
    });
  };
  const answer = (given: string | FieldOption) => {
    sending(onAnswer(given));
  };
  // An answer given with one press is seen taken before it goes in (DESIGN 7, "A pick is seen
  // taken"): its fill sweeps in, the card taking no other meanwhile, then it's sent. It stays
  // filled till the form has it; turned down, the card asks again as it was. `taken` is its place
  // among the card's answers; a card that goes first sends nothing.
  const [taken, setTaken] = useState<number | undefined>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(hold.current);
    },
    [],
  );
  const take = (place: number, send: () => Promise<void>) => {
    setTaken(place);
    setGoing(true);
    const go = () => {
      sending(
        send().finally(() => {
          setTaken(undefined);
        }),
      );
    };
    // With reduced motion it's filled at once, so it goes at once.
    const held = pickTime();
    if (held === 0) go();
    else hold.current = setTimeout(go, held);
  };
  /** What's in the box, as it is, unless the form can't take it. */
  const fillWords = () => {
    const why = problemWith(words);
    if (why === undefined) answer(words);
    else setProblem(why);
  };
  const fillIn = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (ask.with === 'list') {
      const choice = picked === null ? undefined : ask.choices[Number(picked)];
      if (choice !== undefined) {
        answer(choice);
        return;
      }
      setEarly(true);
      box.current?.querySelector<HTMLElement>('button')?.focus();
      return;
    }
    // "Write it", from what they tapped and typed: what's typed alone is filled in as it is.
    if (taps.chosen.length > 0) {
      taps.keepTyped(words);
      onWriteTapped?.(taps.chosen, words);
      return;
    }
    if (nothing) {
      setEarly(true);
      if (taps.offered === undefined) focusBox();
      return;
    }
    fillWords();
  };
  // Two versions, or one piece an entry lacks, stand in the box's place: their own presses are
  // the way on, and nothing is filled in from the card until one is made.
  const picking = two !== undefined || asksOne !== undefined;
  // What's in the box is still being written in, and isn't used until it's all there.
  const landingNow = landing.writing && lands && !picking;
  // "Fill it in" waits only while fillfree is busy at the card: an answer on its way, their words
  // said again in a tone, a draft not yet begun or still being written in. Waiting on them, it's
  // pressed and says what for: a disabled button can't say why, and can't be focused to find out.
  const busy = going || toning || (writing && nothing) || landingNow;
  const skip = (
    <Button variant="link" isDisabled={going} onPress={onSkip}>
      {given === undefined
        ? 'Skip'
        : ask.with === 'ticks' && tickedIn(given).length > 1
          ? 'Keep them'
          : 'Keep it'}
    </Button>
  );
  // Where another ready story fits, a swap to it beside "Skip" (DESIGN 6, "Another story"). It
  // waits while a draft is written, keeping the focus it was pressed with.
  const another =
    draft?.swap === undefined || onSwapDraft === undefined ? undefined : (
      <Button
        variant="link"
        isDisabled={going}
        isPending={writing}
        onPress={() => {
          onSwapDraft(words);
        }}
      >
        Use another story
      </Button>
    );
  // Their capture card for it, at their press (DESIGN 6, "Other ways to answer"): a new story
  // where the box has a story's words, as "Use another story" is one they have. Not on a card
  // gone back to, whose answer is in the form.
  const fromStory =
    (draft?.from.shelf === 'stories' && !resumed) ||
    last?.from === 'story' ||
    asksOne?.from.shelf === 'stories';
  const tellWords =
    tell === 'taps' ? 'Ask me a few questions' : fromStory ? 'Tell a new story' : 'Tell a story';
  const tellLink =
    tell === undefined || onTell === undefined || given !== undefined ? undefined : (
      <Button variant="link" isDisabled={going} onPress={onTell}>
        {tellWords}
      </Button>
    );
  // Over an empty box, with nothing being written into it, that way leads in the main button's
  // place (DESIGN 6, "Other ways to answer", over an empty box): "Fill it in" could only say
  // there's nothing to fill. The first thing typed gives "Fill it in" its place back.
  const leads =
    tellLink !== undefined && nothing && !busy && !picking && taps.offered === undefined;
  // Over an empty box, its taps lead the same way: "Write it", from what they tap.
  const writes = taps.offered !== undefined && (nothing || taps.chosen.length > 0);
  // A draft from the resume, the weaker way (DESIGN 6, "Other ways to answer"): where nothing from
  // the bank or an earlier form is in the box, and nothing they typed, which a draft would replace.
  // It waits while it's written, keeping its focus, and goes once a draft or the reason none came
  // is on screen: after a request that failed, another press asks again, until they type.
  const empty = words.trim() === '';
  const offersResume =
    resumable &&
    asksOne === undefined &&
    taps.offered === undefined &&
    given === undefined &&
    last === undefined &&
    (draft === undefined ? empty : resumed && (writing || (draft.state === 'failed' && empty)));
  const resumeLink =
    !offersResume || onResume === undefined ? undefined : (
      <Button variant="link" isDisabled={going} isPending={writing} onPress={onResume}>
        Draft from my resume for now
      </Button>
    );
  // Their own words in place of a one tap question, for this visit (DESIGN 6, "One thing first").
  const typeLink =
    asksOne === undefined || onTypeOneTap === undefined ? undefined : (
      <Button variant="link" isDisabled={going} onPress={onTypeOneTap}>
        I’ll type it myself
      </Button>
    );
  // Under an answer written from their taps, the way back to them, as they left them.
  const untapLink =
    !taps.written || onUntap === undefined ? undefined : (
      <Button variant="link" isDisabled={going || landingNow} onPress={onUntap}>
        Change what I tapped
      </Button>
    );
  // Where their AI didn't write from their taps, the way on without it: "Write it" asks it again
  // for as long as any is tapped, and what they've typed can stand as the answer.
  const typedLink =
    !taps.failed || !writes ? undefined : (
      <Button
        variant="link"
        isDisabled={going}
        onPress={() => {
          if (!nothing) {
            fillWords();
            return;
          }
          setProblem(ANSWER_FIRST);
          focusBox();
        }}
      >
        Fill in what I typed
      </Button>
    );
  // A delicate question's tone (DESIGN 6), beside "Skip": "Back to my words" once it's written.
  const toneLink =
    tone === undefined ? undefined : tone.toning.is === 'written' ? (
      <Button variant="link" isDisabled={going} onPress={tone.back}>
        Back to my words
      </Button>
    ) : (
      <Button variant="link" isDisabled={going} isPending={toning} onPress={tone.make}>
        Make it brief and positive
      </Button>
    );
  // What they answered the last time a form asked this, or the story they just told the story
  // card, said under the question and before its answers: read first, so the choice that says it
  // is found by name, and a box's words are known for old ones. Not on a card gone back to, which
  // says what was answered on this form.
  // A draft's own line takes that place, saying what's in the box and where it's from, and a
  // tone's line, once one is asked for, what's become of their words.
  const before =
    tone?.line ??
    (asksOne !== undefined
      ? oneTapLine(asksOne)
      : taps.offered !== undefined
        ? ''
        : draft !== undefined
          ? draftLine(draft)
          : given !== undefined ||
              last === undefined ||
              (lastMissed && ask.with === 'words') ||
              ask.with === 'opening' ||
              ask.with === 'file'
            ? ask.with === 'search' && ask.school !== undefined && given === undefined
              ? `“${quoted(ask.school)}” isn’t in this list by that name.`
              : ''
            : ask.with === 'words'
              ? last.from === 'story'
                ? 'Your story is in the box. Change it, or fill it in as it is.'
                : last.asked === undefined
                  ? 'What you answered last time is in the box. Change it, or fill it in as it is.'
                  : askedLine(last.asked)
              : `Last time you answered “${quoted(last.words)}”.`);
  // Where that line is an error, its code under it: their AI didn't answer the tone or the draft.
  const beforeError =
    tone?.line !== undefined
      ? tone.error
      : asksOne === undefined && draft !== undefined && taps.offered === undefined
        ? draftError(draft)
        : undefined;
  // Under the answers: why the question is theirs, or, gone back to, what they answered. Where
  // last time's answer is offered, that's the card's one line.
  const said =
    given !== undefined
      ? ask.with === 'words'
        ? 'What you answered is in the box. Change it, or keep it.'
        : `You answered “${given}”. Choose again, or keep it.`
      : before === ''
        ? taps.offered !== undefined
          ? ''
          : taps.reading
            ? READING
            : why
        : draft !== undefined && !writing
          ? draftFrom(draft)
          : '';
  // On the story card's payoff, that the story is kept and what else it's good for, on a line of its
  // own: the reward for telling it (DESIGN 7, "A story's waits show the story").
  const covers =
    draft?.covers === undefined || writing
      ? ''
      : [
          'Saved to your stories.',
          ...(draft.covers.length === 0
            ? []
            : [
                `It also fits questions about ${new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(draft.covers)}.`,
              ]),
        ].join(' ');
  // What a pick or a "Not quite me" reason taught fillfree, once it's kept (DESIGN 6). It's said by
  // a region on the card from when it shows two, or the link, as one that comes with its words
  // isn't said.
  const learned =
    draft?.notQuite?.taught === true
      ? TAUGHT[draft.notQuite.reason]
      : draft?.learned === undefined
        ? ''
        : learnedOf(draft.learned);
  const notQuite =
    draft?.state === 'written' && draft.notQuite === undefined ? onNotQuite : undefined;
  const [heard, setHeard] = useState(false);
  if (!heard && (two !== undefined || notQuite !== undefined || learned !== '')) setHeard(true);

  return (
    <section
      className={card['card']}
      aria-labelledby={`${title} ${asked}`}
      aria-busy={going}
      data-ground="attention"
    >
      <ForYou id={title} />
      {about !== '' && <p className={styles['about']}>{about}</p>}
      <Asked id={asked} heading={asking}>
        {question}
      </Asked>
      {hint !== '' && <p className={styles['hint']}>{hint}</p>}
      {before !== '' && (
        <div className={styles['before']}>
          {/* A draft's line is said as it changes: writing, then written. So is a tone's, and a
              one tap question's, which a draft's takes over from. */}
          <p
            className={styles['last']}
            {...(draft === undefined && tone === undefined && asksOne === undefined
              ? {}
              : { role: 'status' })}
          >
            {before}
          </p>
          {beforeError !== undefined && <ErrorCode error={beforeError} {...shown} />}
        </div>
      )}
      {ask.with === 'file' ? (
        <>
          <div className={card['answers']}>
            {/* The kinds of file the form says it takes, where it says: the chooser offers those. */}
            <FileTrigger
              {...(ask.accept === undefined
                ? {}
                : {
                    acceptedFileTypes: ask.accept
                      .split(',')
                      .map((each) => each.trim())
                      .filter(Boolean),
                  })}
              onSelect={(files) => {
                const file = files?.item(0);
                if (file) sending(onAttach(file));
              }}
            >
              <Button variant="answer" isDisabled={going}>
                Choose a file
              </Button>
            </FileTrigger>
          </div>
          {said !== '' && <p className={card['caption']}>{said}</p>}
          <div className={styles['foot']}>{skip}</div>
        </>
      ) : ask.with === 'opening' ? (
        <>
          <div className={card['answers']}>
            <Button variant="answer" onPress={onOpen}>
              Show its choices
            </Button>
          </div>
          {/* What pressing it does on the page, said before it's pressed. */}
          <p className={card['caption']}>fillfree opens the list on the page to read them.</p>
          <div className={styles['foot']}>{skip}</div>
        </>
      ) : ask.with === 'search' ? (
        <AskSearch
          asked={asked}
          going={going}
          skip={skip}
          {...(last === undefined ? {} : { last: last.words })}
          {...(ask.school === undefined ? {} : { school: ask.school })}
          {...(found === undefined ? {} : { found })}
          {...(given === undefined ? {} : { given })}
          onSearch={(words) => {
            sending(onSearch(words));
          }}
          {...(taken === undefined ? {} : { taken })}
          onPick={(choice, place) => {
            take(place, () => onAnswer(choice));
          }}
        />
      ) : ask.with === 'tick' || ask.with === 'ticks' ? (
        <AskTicks
          ask={ask}
          asked={asked}
          why={why}
          going={going}
          skip={skip}
          {...(given === undefined ? {} : { given })}
          taken={taken === 0}
          onTick={(boxes) => {
            if (boxes === undefined) take(0, () => onTick(boxes));
            else sending(onTick(boxes));
          }}
          onUntick={() => {
            sending(onUntick());
          }}
        />
      ) : ask.with === 'buttons' ? (
        <>
          <div
            role="group"
            aria-labelledby={asked}
            className={card['answers']}
            // One a row when any is too long to share one, as setup's answers go: a long choice
            // beside two short ones on a row of their own read as three kinds of button.
            data-stacked={
              stacked(ask.choices.map(({ label }) => ({ id: label, words: label }))) || undefined
            }
          >
            {ask.choices.map((choice, index) => (
              <Button
                // A form may word two choices alike, so each is told apart by its place.
                key={index}
                variant="answer"
                isDisabled={going}
                picked={taken === index}
                onPress={() => {
                  take(index, () => onAnswer(choice));
                }}
              >
                {choice.label}
              </Button>
            ))}
          </div>
          {said !== '' && <p className={card['caption']}>{said}</p>}
          <div className={styles['foot']}>{skip}</div>
        </>
      ) : (
        // The browser's own checks stay off: the form on the page is the judge of an answer.
        <form className={styles['answer']} noValidate onSubmit={fillIn}>
          {two !== undefined ? (
            <AskTwo
              versions={two}
              going={going}
              onPick={(at) => {
                onPickVersion?.(at);
              }}
            />
          ) : asksOne !== undefined ? (
            <div ref={oneBox}>
              <AskOneTap
                // Each piece afresh: a pill held as picked belongs to the one it answered.
                key={piece}
                oneTap={asksOne}
                going={going}
                onAnswer={(answer) => onAnswerOneTap?.(answer) ?? Promise.resolve()}
              />
            </div>
          ) : ask.with === 'list' ? (
            <div ref={box}>
              <Select
                aria-labelledby={asked}
                options={ask.choices.map(({ label }, index) => ({ id: String(index), label }))}
                value={picked}
                isDisabled={going}
                {...(early ? { error: PICK_FIRST } : {})}
                onChange={(key) => {
                  setPicked(key === null ? null : String(key));
                }}
              />
            </div>
          ) : (
            // An open answer can be said rather than typed: the microphone in the end of its box,
            // and what it says under it. A line for a fact (an email, a link, a number) is typed.
            // What they can tap for it comes first (DESIGN 6, "Taps on a question's own card"), and
            // the box then asks for the rest.
            <>
              {taps.offered !== undefined && (
                <AskTaps
                  ref={tapsBox}
                  taps={taps.offered}
                  tapped={taps.tapped}
                  waits={going || taps.writing}
                  late={taps.late}
                  onTap={taps.tap}
                />
              )}
              <SayIt
                speech={ask.lines === 'several' ? speech : undefined}
                look="icon"
                isDisabled={going || writing || toning}
                value={words}
                onChange={(said) => {
                  setWords(said);
                  setProblem(undefined);
                }}
                onType={() => {
                  box.current?.querySelector<HTMLElement>('textarea, input')?.focus();
                }}
              >
                {({ trigger, states }) => (
                  <div ref={box} className={styles['words']}>
                    {taps.offered !== undefined && (
                      <p id={moreId} className={tapping['label']}>
                        {taps.offered.more ?? 'In your own words'} (optional)
                      </p>
                    )}
                    <Field
                      aria-labelledby={taps.offered === undefined ? asked : moreId}
                      multiline={ask.lines === 'several'}
                      type={ask.type === 'number' ? 'text' : ask.type}
                      {...(ask.type === 'number' ? { inputMode: 'decimal' as const } : {})}
                      value={words}
                      isDisabled={going}
                      isReadOnly={writing || toning}
                      end={trigger}
                      {...(lands ? { landing, awaits: writing && nothing } : {})}
                      {...(broken !== undefined
                        ? {
                            help: `${broken.why.charAt(0).toUpperCase()}${broken.why.slice(1)}. Change it before you fill it in.`,
                          }
                        : ask.longest === undefined || taps.offered !== undefined
                          ? {}
                          : {
                              help: `${String(words.trim().length)} of ${String(ask.longest)} characters`,
                            })}
                      {...(problem !== undefined
                        ? { error: problem }
                        : early && taps.offered === undefined
                          ? { error: ANSWER_FIRST }
                          : {})}
                      onChange={(typed) => {
                        setWords(typed);
                        setProblem(undefined);
                      }}
                    />
                    {states}
                  </div>
                )}
              </SayIt>
            </>
          )}
          {taps.offered !== undefined && early ? (
            <p role="alert" className={tapping['error']}>
              Tap one, or write a line.
            </p>
          ) : (
            taps.failed && (
              <Failure error={ERRORS.draftUnwritten} className={tapping['error']} {...shown} />
            )
          )}
          {said !== '' ? (
            <p className={card['caption']}>{said}</p>
          ) : (
            // The line that said the question was being read keeps its room once there's nothing to
            // tap, or they've begun to type, so the button under it stays where it is.
            taps.waited &&
            taps.offered === undefined && (
              <p aria-hidden="true" className={card['caption']}>
                {NBSP}
              </p>
            )
          )}
          {covers !== '' && <p className={card['caption']}>{covers}</p>}
          {notQuite !== undefined && (
            <NotQuiteMe going={going} waits={landingNow} onReason={notQuite} />
          )}
          {learned !== '' && (
            <p aria-hidden="true" className={card['caption']}>
              {learned}
            </p>
          )}
          {heard && (
            <p role="status" className={styles['spoken']}>
              {learned}
            </p>
          )}
          <div className={styles['foot']}>
            {leads ? (
              <Button variant="primary" isDisabled={going} onPress={onTell}>
                {tellWords}
              </Button>
            ) : (
              !picking && (
                // Inert while the draft is written in, so a press here is the card's, finishing the
                // writing: only disabled, the button would have it by the time it's let go.
                // Its words and its name change with what it does, and once an answer is written it's
                // another button: one press more never fills in what they haven't read.
                <Button
                  key={writes ? 'write' : 'fill'}
                  variant="primary"
                  type="submit"
                  isDisabled={busy && !taps.writing}
                  isPending={taps.writing}
                  inert={landingNow}
                >
                  {taps.writing ? 'Writing it…' : writes ? 'Write it' : 'Fill it in'}
                </Button>
              )
            )}
            {another === undefined &&
            tellLink === undefined &&
            typeLink === undefined &&
            untapLink === undefined &&
            typedLink === undefined &&
            resumeLink === undefined &&
            toneLink === undefined ? (
              skip
            ) : (
              // Two links or more keep a row of their own under "Fill it in", so the foot doesn't
              // move as one comes or goes; so does "Skip" under a way to something new that leads.
              <div className={styles['links']}>
                {another}
                {!leads && tellLink}
                {typeLink}
                {untapLink}
                {typedLink}
                {resumeLink}
                {toneLink}
                {skip}
              </div>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
