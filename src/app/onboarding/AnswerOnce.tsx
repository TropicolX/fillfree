import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  answerWords,
  countryCodeOf,
  countryName,
  questionOf,
  Standing,
  standingKey,
  type StandingTopic,
} from '../../bank/standing';
import type { BankRepository } from '../../bank/repository';
import { NotSaved } from '../../errors/NotSaved';
import { logger } from '../../lib/logger';
import { profileInUse } from '../answers';
import { countryOfState } from '../../bank/states';
import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Toasts } from '../../ui/components/Toast';
import { Waiting } from '../../ui/components/Waiting';
import desk from './desk.module.css';
import { lockIcon } from './lock-icon';
import { OwnPaper } from './OwnPaper';
import { Acts, StepPage } from './StepPage';
import { elsewhereNote, startRows } from './work-rights';
import { WorkRights } from './WorkRights';
import { AnswerCard, choicesOf } from './AnswerCard';
import { GroupsCard } from './GroupsCard';
import { MoreCard } from './MoreCard';
import { countOf, SavedAnswers, type SavedRow } from './SavedAnswers';
import styles from './answer-once.module.css';
import { MORE, moreAsOne, QUESTIONS, SELF_ID } from './answer-once-questions';

/** The questions a self-ID card's "prefer not to say to all of these" answers: its own group. */
const groupOf = (topic: StandingTopic) =>
  SELF_ID.includes(topic) ? SELF_ID : MORE.includes(topic) ? MORE : undefined;

/** Under the cards of MORE with a list, whose words a form may not share. */
const NOT_HERE = 'Not here? “Ask me when it comes up” lets you answer each form in its own words.';

/**
 * A question on a card. Its key is its answer's, so "moving" is answered once a "moving for a job"
 * answer is saved; "work" is the card of countries.
 */
interface Question {
  key: string;
  topic: StandingTopic;
  leaveOut?: string | undefined;
}

/** The "More about you" card, as the card just answered. */
const MORE_CARD = { key: 'more', topic: 'more' } as const;

/**
 * What ethnicity's card starts with ticked when it's brought back: the groups saved, or "Prefer not
 * to say" where that was said. Nothing where nothing was.
 */
const tickedOf = (saved: readonly Standing[]): readonly string[] => {
  const before = saved.find((each) => each.topic === 'ethnicity');
  return before === undefined ? [] : (before.groups ?? ['not-say']);
};

/**
 * How long an answer's small moment keeps the question it answered: the next starts coming in 700
 * ms in and takes 320 ms more. After the last there's no next, and the step says it's done.
 */
const MOMENT = 1100;
const LAST_MOMENT = 700;

/** What a saved answer's line and its "saved" line call it: "Work in Kenya", "Start date". */
const labelOf = (standing: Standing) =>
  questionOf(standing.topic, standing.topic === 'work' ? standing.country : undefined).label;

/**
 * What a card says: its label and question, and a line under the question. Everywhere else's
 * question follows on from the countries card's.
 */
const faceOf = (asked: Question, listed: readonly string[]) =>
  asked.topic === 'elsewhere'
    ? { label: 'Right to work', question: 'And everywhere else?', note: elsewhereNote(listed) }
    : {
        ...questionOf(asked.topic),
        note: MORE.includes(asked.topic) && asked.topic !== 'transgender' ? NOT_HERE : undefined,
      };

/**
 * Setup's "your answers" (SPEC 4.1, step 5): the questions fillfree never guesses (2.4), one at a
 * time. Picking an answer saves it, writes it on the sheet of saved answers on the desk, and brings
 * the next question. Any can wait for a form to ask it, and the rest can all wait at once; one
 * answered or left comes back from its line on the sheet. The step is finished once each is answered
 * or left for a form.
 */
export function AnswerOnce({
  bar,
  own,
  bank,
  settings,
  profiles,
  onFinished,
  onContinue,
  continueWords = 'Continue',
}: {
  bar: ReactNode;
  /** Their own paper, which the sheet of answers lies over. */
  own: Profile | undefined;
  bank: Pick<BankRepository, 'standingAnswers' | 'saveStanding' | 'saveWorkRights'>;
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  /** The profiles, for the country on the resume. */
  profiles: Pick<ProfilesRepository, 'get'>;
  /**
   * Every question is answered or left for a form, so the step is finished: `now` when that
   * happened on this visit, not before it.
   */
  onFinished: (now: boolean) => void;
  /** Goes on to the next step; `all` says whether every question is kept as answered or left. */
  onContinue: (all: boolean) => void;
  /** The way on's words: "Back to settings" when settings opened the step. */
  continueWords?: string;
}) {
  const [saved, setSaved] = useState<readonly Standing[] | undefined>();
  const [later, setLater] = useState<readonly string[] | undefined>();
  // A question brought back from its line on the sheet, by its key, until it's answered again or
  // kept as it is.
  const [again, setAgain] = useState<string>();
  // The countries they can already work in, by code, once they've said: null until then.
  const [workIn, setWorkIn] = useState<readonly string[] | null | undefined>();
  // The country on the resume, if any, which the countries card suggests.
  const [fromResume, setFromResume] = useState<readonly string[] | undefined>();
  const [said, setSaid] = useState('');
  // Whether "More about you" was answered "Answer them now" on this visit, bringing their cards.
  const [opened, setOpened] = useState(false);
  // The answer being saved: its card shows it picked and takes no other until the next card.
  const [picking, setPicking] = useState<{ key: string; choice: string }>();
  /** What the card asking now couldn't save, and the way to save it again. */
  const [unsaved, setUnsaved] = useState<{
    key: string | undefined;
    again: () => Promise<void>;
  }>();
  // The answer just saved, SPEC 4.1's small moment: its row drops into the list, the count turns
  // over, and the card it answered stays a moment, as picked, fading as the next one comes in. The
  // countries card saves a row a country, `fresh`, each dropping in after the one before.
  const [landed, setLanded] = useState<{
    question: Question | typeof MORE_CARD;
    choice: string;
    count: string;
    fresh: readonly string[];
    /** On the ethnicity card, what was ticked, as it stays a moment. */
    ticked?: readonly string[];
    /** Whether the card offered "prefer not to say to all of these", as it stays a moment. */
    declines?: boolean;
  }>();
  const saving = useRef(false);
  // Whether a card was answered or left on this visit, after which each new card's question takes
  // focus.
  const moved = useRef(false);
  const question = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    void bank
      .standingAnswers()
      .catch(() => [])
      .then(setSaved);
    void settings
      .get('answersAskLater')
      .catch(() => [])
      .then(setLater);
    void settings
      .get('workIn')
      .catch(() => null)
      .then(setWorkIn);
    // Read with the rest, before any card shows, so the first card never changes under them.
    void profileInUse({ settings, profiles })
      .then((profile) => {
        // The country on the resume, or the one its state is in: "Portland, OR" is in the US.
        const { phone = '', location } = profile?.contact ?? {};
        const written = location?.country ?? '';
        return written === ''
          ? countryOfState(location?.region ?? '', phone)
          : countryCodeOf(written);
      })
      .catch(() => undefined)
      .then((code) => {
        setFromResume(code === undefined ? [] : [code]);
      });
  }, [bank, settings, profiles]);

  const listed = workIn ?? [];
  const questions: readonly Question[] = QUESTIONS.map((each) => ({ key: each.topic, ...each }));
  const answered = (key: string) => saved?.some((each) => standingKey(each) === key) === true;
  const left = (key: string) => later?.includes(key) === true;
  // Where they can already work comes first, as one card of countries: open until they say or leave
  // it, and shown as well while it's brought back.
  const workOpen = workIn === null && !left('work');
  const onWork = workOpen || again === 'work';
  /** Whether any question is still to be answered or left: one brought back isn't. */
  const stillOpen = workOpen || questions.some(({ key }) => !answered(key) && !left(key));
  // Once what's saved has been read: with nothing left open, the step is finished, on this visit
  // if a question was open on it.
  const isRead = saved !== undefined && later !== undefined && workIn !== undefined;
  // Whether a question was open on this visit: then the step finishes on it, and its end plays.
  const [openHere, setOpenHere] = useState(false);
  if (isRead && stillOpen && !openHere) setOpenHere(true);
  const finished = useRef(onFinished);
  useEffect(() => {
    finished.current = onFinished;
  });
  useEffect(() => {
    if (isRead && !stillOpen) finished.current(openHere);
  }, [isRead, stillOpen, openHere]);
  const next = onWork
    ? undefined
    : again === undefined
      ? questions.find(({ key }) => !answered(key) && !left(key))
      : questions.find(({ key }) => key === again);
  // The questions of MORE stand as one, "More about you", until its "Answer them now" on this
  // visit, or until one of them is answered or left on its own; its card asks in place of the first
  // of them.
  const asOne = moreAsOne({ saved: saved ?? [], later: later ?? [] }, opened);
  const onMore = again === undefined && asOne && next !== undefined && MORE.includes(next.topic);
  const isAsking = onWork || next !== undefined;
  useEffect(() => {
    if (landed === undefined) return;
    const over = setTimeout(
      () => {
        setLanded(undefined);
      },
      isAsking ? MOMENT : LAST_MOMENT,
    );
    return () => {
      clearTimeout(over);
    };
  }, [landed, isAsking]);
  // With nothing left to ask, the step says so once the last answer has landed. The first time on
  // this visit that plays; an answer changed from there, and it stands.
  const isDone = isRead && !isAsking && landed === undefined;
  const [end, setEnd] = useState<'to come' | 'now' | 'before'>('to come');
  if (isDone && end === 'to come') setEnd(openHere ? 'now' : 'before');
  if (isAsking && end === 'now') setEnd('before');
  /** Whether nothing's left to ask, an answer brought back to change aside. */
  const isOver = isDone || (isRead && !stillOpen && end !== 'to come');
  /** What they said to a question, shown on its card while they change it, chosen and in words. */
  const currentOf = (key: string) => {
    const before = saved?.find((each) => standingKey(each) === key);
    return before === undefined ? undefined : { choice: before.choice, words: answerWords(before) };
  };
  /** Leaves an answer as it was: the card being changed goes, and the step carries on. */
  const keep = () => {
    moved.current = true;
    setUnsaved(undefined);
    setPicking(undefined);
    setAgain(undefined);
  };
  // The sheet's lines, all there from the start: a country they can work in each, one line until
  // they say, then every question. So the count never changes its total as they're answered but
  // for the countries.
  const workRows: SavedRow[] =
    listed.length === 0
      ? [
          {
            key: 'work',
            label: 'Right to work',
            ...(workIn === null ? { isLeft: left('work') } : { says: 'No country yet' }),
          },
        ]
      : listed.map((country) => ({
          key: `work:${country}`,
          // Its own name, as the answer says what about it.
          label: countryName(country).replace(/^the /, ''),
          says: currentOf(`work:${country}`)?.words,
        }));
  const rows: SavedRow[] = [
    ...workRows,
    ...questions.map(({ key, topic }) => ({
      key,
      label: questionOf(topic).label,
      says: currentOf(key)?.words,
      isLeft: left(key),
    })),
  ];
  const count = countOf(rows);
  const isSomeSaved = rows.some(({ says }) => says !== undefined);
  const asked = onWork
    ? workRows.map((row) => row.key)
    : onMore
      ? MORE.filter((topic) => !answered(topic))
      : next === undefined
        ? []
        : [next.key];

  /**
   * Runs one change of answers at a time, so a quick second key can't answer a card twice. The
   * person has moved on the step before the change, as a change that saves nothing ("Answer them
   * now") brings the next card at once, within the key's own event.
   */
  const once = async (change: () => Promise<void>): Promise<void> => {
    if (saving.current) return;
    saving.current = true;
    moved.current = true;
    try {
      await change();
      setUnsaved(undefined);
    } catch (error) {
      logger.error('Setup: an answer wasn’t saved', error);
      // The card stays as it was picked, and says so, to be tried again or answered another way.
      saving.current = false;
      setUnsaved({ key, again: () => once(change) });
    }
  };

  const save = async (answers: readonly Standing[]) => {
    for (const answer of answers) await bank.saveStanding(answer);
    const keys = new Set(answers.map(standingKey));
    setSaved((before) => [
      ...(before ?? []).filter((each) => !keys.has(standingKey(each))),
      ...answers,
    ]);
  };

  const answer = (asked: Question, standing: Standing, declines: boolean) =>
    once(async () => {
      setPicking({ key: asked.key, choice: standing.choice });
      await bank.saveStanding(standing);
      // In one go, so the next card comes in fading, and is never shown at once first.
      setSaved((before) => [
        ...(before ?? []).filter((each) => standingKey(each) !== asked.key),
        standing,
      ]);
      setLanded({
        question: asked,
        choice: standing.choice,
        count,
        fresh: [asked.key],
        declines,
        ...(standing.topic === 'ethnicity' ? { ticked: standing.groups ?? ['not-say'] } : {}),
      });
      setSaid(`Saved: ${labelOf(standing)}, ${answerWords(standing)}.`);
      setAgain(undefined);
    });

  /** Keeps where they can already work, a work answer a country, in place of any earlier. */
  const saveWork = (rows: readonly { country: string; choice: 'yes' | 'later' }[]) =>
    once(async () => {
      await bank.saveWorkRights(rows);
      const codes = rows.map(({ country }) => country);
      await settings.update('workIn', () => codes);
      const answers = rows.map(({ country, choice }) =>
        Standing.parse({ topic: 'work', country, choice }),
      );
      // In one go, so the next card comes in fading, and is never shown at once first.
      setSaved((before) => [...(before ?? []).filter(({ topic }) => topic !== 'work'), ...answers]);
      setWorkIn(codes);
      setAgain(undefined);
      setLanded({
        question: { key: 'work', topic: 'work' },
        choice: '',
        count,
        fresh: answers.map(standingKey),
      });
      setSaid(
        answers.length === 0
          ? 'Saved: Where you can work, none.'
          : `Saved: ${answers.map((each) => `${labelOf(each)}, ${answerWords(each)}`).join('. ')}.`,
      );
    });

  /** Leaves questions for a form to ask, by their keys; their cards don't come back. */
  const leave = (keys: readonly string[]) =>
    settings
      .update('answersAskLater', (stored) => [...new Set([...stored, ...keys])])
      .then(setLater);

  const askLater = ({ key, topic }: Question) =>
    once(async () => {
      await leave([key]);
      setAgain(undefined);
      setSaid(`${questionOf(topic).label}: fillfree will ask when a form does.`);
    });

  /** Leaves where they can work for a form to ask, and everywhere else with it. */
  const workLater = () =>
    once(async () => {
      await leave(['work', ...(answered('elsewhere') ? [] : ['elsewhere'])]);
      setAgain(undefined);
      setSaid('Where you can work: fillfree will ask when a form does.');
    });

  /** "Prefer not to say" to each question of a self-ID group still open: not answered or left. */
  const notSayTo = (group: readonly StandingTopic[]) =>
    group
      .filter((topic) => !answered(topic) && !left(topic))
      .map((topic) => Standing.parse({ topic, choice: 'not-say' }));

  const declineAll = (group: readonly StandingTopic[]) =>
    once(async () => {
      await save(notSayTo(group));
      setSaid('Saved: prefer not to say, to each of these.');
    });

  /**
   * Answers "More about you" as a pill answers its card: its own card next, or "Prefer not to say"
   * to each of them, their rows dropping into the list. Either way the card stays a moment, picked.
   */
  const answerMore = (choice: 'now' | 'not-say') =>
    once(async () => {
      const answers = choice === 'now' ? [] : notSayTo(MORE);
      setPicking({ key: MORE_CARD.key, choice });
      if (answers.length > 0) await save(answers);
      setOpened(choice === 'now');
      setLanded({ question: MORE_CARD, choice, count, fresh: answers.map(standingKey) });
      if (choice === 'not-say') setSaid('Saved: prefer not to say, to each of these.');
    });

  const moreLater = () =>
    once(async () => {
      await leave(MORE);
      setSaid('More about you: fillfree will ask when a form does.');
    });

  // The questions neither answered nor left, which "Skip the rest" leaves for a form.
  const open = questions.filter(({ key }) => !answered(key) && !left(key));

  /**
   * Leaves every open question for a form and goes on, the step finished. Through `once`, so not
   * while an answer saves, whose card it would leave too. If the setting can't be
   * saved, it goes on all the same, as asked: the cards come back next time, and the step waits in
   * "finish setting up".
   */
  const skipRest = () =>
    once(async () => {
      const kept = await leave([...(workOpen ? ['work'] : []), ...open.map(({ key }) => key)]).then(
        () => true,
        () => false,
      );
      onContinue(kept);
    });

  // The next card takes picks only once it's shown, so a quick second key can't answer the card
  // before it again. Its question takes focus, so screen readers say it and its keys still answer.
  const key = onWork ? 'work' : onMore ? MORE_CARD.key : next?.key;
  // With none after it, one brought back to change gives the keyboard back to its line.
  const broughtBack = useRef<string>(undefined);
  useEffect(() => {
    saving.current = false;
    if (!moved.current) return;
    if (key !== undefined) {
      question.current?.focus();
      return;
    }
    const line = broughtBack.current;
    broughtBack.current = undefined;
    if (line === undefined) return;
    document
      .querySelector<HTMLElement>(`[data-line="${CSS.escape(line)}"] button`)
      ?.focus({ preventScroll: true });
  }, [key]);
  // The questions the card asking now declines all at once, if it's a self-ID card not brought
  // back to change, and more of its group than its own question is open: else its own "Prefer
  // not to say" says the same.
  const ofGroup = next === undefined || again !== undefined ? undefined : groupOf(next.topic);
  const group = ofGroup !== undefined && notSayTo(ofGroup).length > 1 ? ofGroup : undefined;

  // Changing what they said, its card can keep it; one they never answered can wait for a form.
  const isChanging = again !== undefined && (again === 'work' ? workIn !== null : answered(again));
  const keepWords = isChanging ? 'Keep my answer' : undefined;
  const notSaved =
    unsaved !== undefined && unsaved.key === key ? (
      <NotSaved step="onboarding" again={unsaved.again} />
    ) : undefined;
  const isReady = isRead && fromResume !== undefined;

  return (
    <StepPage
      bar={bar}
      state={isOver ? 'done' : 'asking'}
      title={
        !isOver ? (
          'answer once, never again.'
        ) : isSomeSaved ? (
          <>
            your answers are{' '}
            <Highlighter size="setup" {...(end === 'now' ? { sweepAt: 3 } : {})}>
              saved.
            </Highlighter>
          </>
        ) : (
          // Every question left for a form, there's no answer to say is saved.
          'asked when they come up.'
        )
      }
      // With every question answered, it stops telling how to answer.
      lead={
        !isOver
          ? 'fillfree never guesses these. Most take one press.'
          : isSomeSaved
            ? 'fillfree never guesses these. You can change any of them here, or in Settings later.'
            : 'fillfree never guesses these, so it’ll ask you each one when a form does.'
      }
      footer={
        <p className={styles['private']}>
          {lockIcon}
          Your answers stay on this device, and each is used only where a form asks for it.
        </p>
      }
      says={said}
      deskAs="part"
      desk={
        <>
          <OwnPaper className={`${desk['own'] ?? ''} ${desk['under'] ?? ''}`} profile={own} />
          {isReady && (
            <SavedAnswers
              rows={rows}
              asked={asked}
              isArriving={landed !== undefined}
              landed={landed}
              stamped={isOver && isSomeSaved ? (end === 'now' ? 'now' : 'before') : undefined}
              onChange={(from) => {
                moved.current = true;
                broughtBack.current = from;
                setUnsaved(undefined);
                // The answer that was just saved isn't being saved now: brought back, its card
                // shows it quietly, as said, and plays no landing again.
                setPicking(undefined);
                setAgain(from.startsWith('work') ? 'work' : from);
              }}
            />
          )}
        </>
      }
    >
      {!isReady && <Waiting>Getting your answers</Waiting>}
      {isReady && (isAsking || landed !== undefined) && (
        <section className={styles['asking']} aria-labelledby="the-question">
          {/* The card just answered, as it was picked, fading as the next comes in. It keeps the
              key it had, first in place as it was, so it's the same element, and its pill's fill
              and check play on from the press rather than over. */}
          {landed !== undefined && (
            <div
              key={landed.question.key}
              className={`${styles['face'] ?? ''} ${moment['out'] ?? ''}`}
              {...at(6)}
              inert
              aria-hidden="true"
            >
              {/* The countries card keeps its rows, as answered, the same way. */}
              {landed.question.topic === 'work' ? (
                <WorkRights
                  still
                  start={[]}
                  question={undefined}
                  onSave={() => undefined}
                  onLater={() => undefined}
                />
              ) : landed.question.topic === 'more' ? (
                <MoreCard
                  still
                  picked={landed.choice}
                  question={undefined}
                  onPick={() => undefined}
                  onLater={() => undefined}
                />
              ) : landed.question.topic === 'ethnicity' ? (
                <GroupsCard
                  still
                  ticked={landed.ticked}
                  question={undefined}
                  onAnswer={() => undefined}
                  onLater={() => undefined}
                  onDeclineAll={landed.declines === true ? () => undefined : undefined}
                />
              ) : (
                <AnswerCard
                  still
                  topic={landed.question.topic}
                  face={faceOf(landed.question, listed)}
                  choices={choicesOf(landed.question.topic, landed.question.leaveOut)}
                  picked={landed.choice}
                  question={undefined}
                  onAnswer={() => undefined}
                  onLater={landed.question.topic === 'elsewhere' ? undefined : () => undefined}
                  onDeclineAll={landed.declines === true ? () => undefined : undefined}
                />
              )}
            </div>
          )}
          {isAsking && (
            <div
              key={key}
              className={`${styles['face'] ?? ''} ${landed === undefined ? '' : (moment['in'] ?? '')}`}
              {...(landed === undefined ? {} : at(7))}
            >
              {onWork ? (
                <WorkRights
                  start={startRows(saved, fromResume)}
                  question={question}
                  unsaved={notSaved}
                  onSave={(rows) => void saveWork(rows)}
                  onLater={isChanging ? keep : () => void workLater()}
                  laterWords={keepWords}
                />
              ) : next === undefined ? null : onMore ? (
                <MoreCard
                  question={question}
                  picked={picking?.key === MORE_CARD.key ? picking.choice : undefined}
                  unsaved={notSaved}
                  onPick={(choice) => void answerMore(choice)}
                  onLater={() => void moreLater()}
                />
              ) : next.topic === 'ethnicity' ? (
                <GroupsCard
                  question={question}
                  ticked={tickedOf(saved)}
                  current={again === undefined ? undefined : currentOf(next.key)?.words}
                  unsaved={notSaved}
                  onAnswer={(standing) => void answer(next, standing, group !== undefined)}
                  onLater={isChanging ? keep : () => void askLater(next)}
                  laterWords={keepWords}
                  onDeclineAll={group === undefined ? undefined : () => void declineAll(group)}
                />
              ) : (
                <AnswerCard
                  topic={next.topic}
                  face={faceOf(next, listed)}
                  choices={choicesOf(next.topic, next.leaveOut)}
                  picked={picking?.key === next.key ? picking.choice : undefined}
                  current={again === undefined ? undefined : currentOf(next.key)}
                  question={question}
                  unsaved={notSaved}
                  onAnswer={(standing) => void answer(next, standing, group !== undefined)}
                  // "Ask me each time" is everywhere else's own way to wait for a form.
                  onLater={
                    isChanging
                      ? keep
                      : next.topic === 'elsewhere'
                        ? undefined
                        : () => void askLater(next)
                  }
                  laterWords={keepWords}
                  onDeclineAll={group === undefined ? undefined : () => void declineAll(group)}
                />
              )}
            </div>
          )}
        </section>
      )}
      {isReady &&
        (isDone ? (
          <Acts key="done">
            <Button
              variant="primary"
              big
              onPress={() => {
                onContinue(true);
              }}
            >
              {continueWords}
            </Button>
          </Acts>
        ) : (
          stillOpen && (
            <div className={styles['rest']}>
              <Button variant="link" onPress={() => void skipRest()}>
                Skip the rest
              </Button>
            </div>
          )
        ))}
      <Toasts />
    </StepPage>
  );
}
