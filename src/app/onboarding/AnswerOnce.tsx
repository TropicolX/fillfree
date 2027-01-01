import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  answerWords,
  countryCodeOf,
  questionOf,
  Standing,
  standingKey,
  type StandingTopic,
} from '../../bank/standing';
import type { BankRepository } from '../../bank/repository';
import { NotSaved } from '../../errors/NotSaved';
import { logger } from '../../lib/logger';
import { DOT } from '../../lib/text';
import { profileInUse } from '../answers';
import { countryOfState } from '../../bank/states';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { at, timeOf } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { lockIcon } from './lock-icon';
import { StepPage } from './StepPage';
import { elsewhereNote, startRows } from './work-rights';
import { WorkRights } from './WorkRights';
import { AnswerCard, choicesOf } from './AnswerCard';
import { AnswersDone } from './AnswersDone';
import { GroupsCard } from './GroupsCard';
import { MoreCard } from './MoreCard';
import { labelOf, SavedAnswers } from './SavedAnswers';
import styles from './answer-once.module.css';
import { MORE, moreAsOne, QUESTIONS, SELF_ID, stillToAnswer } from './answer-once-questions';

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

/** The order saved answers are listed in, after work: the questions'. */
const LISTED: readonly StandingTopic[] = [
  'elsewhere',
  'moving',
  'start',
  'salary',
  'gender',
  'ethnicity',
  'disability',
  'veteran',
  'orientation',
  'transgender',
  'religion',
  'pronouns',
];

/**
 * What ethnicity's card starts with ticked when it's brought back: the groups saved, or "Prefer not
 * to say" where that was said. Nothing where nothing was.
 */
const tickedOf = (saved: readonly Standing[]): readonly string[] => {
  const before = saved.find((each) => each.topic === 'ethnicity');
  return before === undefined ? [] : (before.groups ?? ['not-say']);
};

/**
 * How long an answer's small moment keeps the card it answered: the next card starts coming in 700
 * ms in and takes 320 ms more.
 */
const MOMENT = 1100;

/**
 * What a card says: its label and question, and a line under the question. Everywhere else shares
 * the countries card's label, and its question follows on from that card's.
 */
const faceOf = (asked: Question, listed: readonly string[]) =>
  asked.topic === 'elsewhere'
    ? { label: 'Right to work', question: 'And everywhere else?', note: elsewhereNote(listed) }
    : {
        ...questionOf(asked.topic),
        note: MORE.includes(asked.topic) && asked.topic !== 'transgender' ? NOT_HERE : undefined,
      };

/**
 * Onboarding's "answer once" (SPEC 4.1, step 5): the questions fillfree never guesses (2.4), one
 * card at a time. Picking an answer saves it and brings the next card, and saved ones stack up in a
 * list beside the card. Any card can wait for a form to ask it, and the rest can all wait at once.
 * "Continue" goes on at any point; the step is finished once each is answered or left for a form.
 */
export function AnswerOnce({
  bar,
  beside,
  bank,
  settings,
  profiles,
  onFinished,
  onContinue,
  continueWords = 'Continue',
}: {
  bar: ReactNode;
  /** What setup has given fillfree so far, beside the title: first setup only. */
  beside?: ReactNode;
  bank: Pick<BankRepository, 'standingAnswers' | 'saveStanding' | 'saveWorkRights'>;
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  /** The profiles, for the country on the resume. */
  profiles: Pick<ProfilesRepository, 'get'>;
  /**
   * Every question is answered or left for a form, so the step is finished: `now` when that
   * happened on this visit, not before it.
   */
  onFinished: (now: boolean) => void;
  /** Goes on to the next step; `all` says whether every question was answered or left. */
  onContinue: (all: boolean) => void;
  /** The way on's words: "Back to settings" when settings opened the step. */
  continueWords?: string;
}) {
  const [saved, setSaved] = useState<readonly Standing[] | undefined>();
  const [later, setLater] = useState<readonly string[] | undefined>();
  // A saved answer being changed, by its question's key: its card comes back until it's answered
  // again or kept as it is.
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
  useEffect(() => {
    if (landed === undefined) return;
    const over = setTimeout(() => {
      setLanded(undefined);
    }, MOMENT);
    return () => {
      clearTimeout(over);
    };
  }, [landed]);
  // While an answer lands, the card is as tall as the taller of the two in it. Once the one answered
  // goes, the card eases to the next one's height rather than jumping, with everything under it;
  // with reduced motion, it changes at once. Its height is the one size on this step that moves.
  const card = useRef<HTMLElement>(null);
  const tall = useRef<number>(undefined);
  useLayoutEffect(() => {
    const section = card.current;
    if (section === null) return;
    if (landed !== undefined) {
      tall.current = section.getBoundingClientRect().height;
      return;
    }
    const from = tall.current;
    tall.current = undefined;
    const to = section.getBoundingClientRect().height;
    if (from === undefined || from <= to) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const token = (name: string) => getComputedStyle(section).getPropertyValue(name).trim();
    section.animate([{ height: `${String(from)}px` }, { height: `${String(to)}px` }], {
      duration: timeOf('--moment-in', 320, section),
      easing: token('--ease-out'),
    });
  }, [landed]);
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
  // Where they can already work comes first, as one card of countries.
  // Where they can work is open until they say or leave it; its card also shows while it's changed.
  // Open is what "Still to answer" and "Skip the rest" go by.
  const workOpen = workIn === null && !left('work');
  const onWork = workOpen || again === 'work';
  /** Whether any question is still to be answered or left: a change under way isn't one. */
  const stillOpen = workOpen || questions.some(({ key }) => !answered(key) && !left(key));
  // Once what's saved has been read: with nothing left open, the step is finished, on this visit
  // if a question was open on it.
  const read = saved !== undefined && later !== undefined && workIn !== undefined;
  // Whether a question was open on this visit: then the step finishes on it, and its end plays.
  const [openHere, setOpenHere] = useState(false);
  if (read && stillOpen && !openHere) setOpenHere(true);
  const finished = useRef(onFinished);
  useEffect(() => {
    finished.current = onFinished;
  });
  useEffect(() => {
    if (read && !stillOpen) finished.current(openHere);
  }, [read, stillOpen, openHere]);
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
  // The step's end plays once a visit: left to change an answer and come back to, it stands.
  const atEnd = !onWork && next === undefined;
  const [end, setEnd] = useState<'to come' | 'shown' | 'over'>('to come');
  if (openHere && atEnd && end === 'to come') setEnd('shown');
  if (!atEnd && end === 'shown') setEnd('over');
  // With nothing left to ask, the step's title and lead say so, as a connected AI's and a pinned
  // icon's do, once the last answer has landed. An answer changed from there doesn't unsay it.
  const [allDone, setAllDone] = useState(false);
  if (!allDone && read && !stillOpen && landed === undefined) setAllDone(true);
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
  // The count is of what the list can hold: a row a country they can work in, one until they say.
  const shown = [...listed.map((country) => `work:${country}`), ...LISTED].flatMap(
    (key) => saved?.filter((each) => standingKey(each) === key) ?? [],
  );
  // Every question counts from the start, MORE's four too while they stand as one card, so the
  // count never changes its total as they're answered ("0 of 10" read wrong against "13 of 13").
  const total = (workIn === null ? 1 : listed.length) + questions.length;
  const count = `${String(shown.length)} of ${String(total)}`;
  // At the step's end: how many of the answers saved prefer not to say, and how many questions are
  // left for a form to ask, where they can work as one.
  const kept = shown.filter(({ choice }) => choice === 'not-say').length;
  const leftForForm =
    (workIn === null && left('work') ? 1 : 0) + questions.filter(({ key }) => left(key)).length;
  // What's still to come on this step, under what's saved: the card asking now first. A question
  // left for a form is done with here, so it isn't one of them. It waits, as the card does, for
  // what was saved, what was left and where they can work, each read on its own.
  const pending =
    saved === undefined || later === undefined || workIn === undefined
      ? []
      : stillToAnswer({ saved, later, workIn }, opened).map((key) => ({
          key,
          label:
            key === 'work'
              ? 'Right to work'
              : key === 'more'
                ? // Its four questions, so the list adds up to the count.
                  `More about you${DOT}${String(MORE.length)}`
                : questionOf(key).label,
        }));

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
      const count = `${String(shown.length)} of ${String(total)}`;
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
      const count = `${String(shown.length)} of ${String(total)}`;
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
      setSaid(`${questionOf(topic).label}: fillfree will ask when a form does.`);
    });

  /** Leaves where they can work for a form to ask, and everywhere else with it. */
  const workLater = () =>
    once(async () => {
      await leave(['work', 'elsewhere']);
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
      const count = `${String(shown.length)} of ${String(total)}`;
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
  useEffect(() => {
    saving.current = false;
    if (moved.current) question.current?.focus();
  }, [key]);
  // The questions the card asking now declines all at once, if it's a self-ID card not brought
  // back to change, and more of its group than its own question is open: else its own "Prefer
  // not to say" says the same.
  const ofGroup = next === undefined || again !== undefined ? undefined : groupOf(next.topic);
  const group = ofGroup !== undefined && notSayTo(ofGroup).length > 1 ? ofGroup : undefined;

  return (
    <StepPage
      bar={bar}
      {...(beside !== undefined && { beside })}
      title={
        // Every question left for a form, there's no answer to say is saved.
        allDone && shown.length > 0 ? (
          <Fragment key="done">
            your answers are{' '}
            <Highlighter size="step" {...(openHere ? { sweepAt: 0 } : {})}>
              saved.
            </Highlighter>
          </Fragment>
        ) : (
          <Fragment key="asking">
            answer once,{' '}
            <Highlighter size="step" sweepAt={0}>
              never again.
            </Highlighter>
          </Fragment>
        )
      }
      // With every question answered, it stops telling how to answer (DESIGN, "A step's words once
      // it's done").
      lead={
        allDone
          ? 'fillfree never guesses these. You can change any answer here, or in Settings later.'
          : 'fillfree never guesses these. Most take one choice. Skip any, and it’ll ask when one comes up.'
      }
    >
      <div className={styles['columns']}>
        {/* The question comes first, as the step's main thing: first to a keyboard and a screen
            reader, and on top once there's no room for the two side by side. Beside it, the
            column is on its left, as the reference has it (`row-reverse`). */}
        {saved !== undefined &&
          later !== undefined &&
          workIn !== undefined &&
          fromResume !== undefined && (
            <div className={styles['asking']}>
              <section ref={card} className={styles['card']} aria-labelledby="the-question">
                {/* The card just answered, as it was picked, fading as the next comes in. It keeps
                    the key it had, first in place as it was, so it's the same element, and its
                    pill's fill and check play on from the press rather than over. */}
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
                        onLater={
                          landed.question.topic === 'elsewhere' ? undefined : () => undefined
                        }
                        onDeclineAll={landed.declines === true ? () => undefined : undefined}
                      />
                    )}
                  </div>
                )}
                <div
                  key={key ?? 'done'}
                  className={`${styles['face'] ?? ''} ${landed === undefined ? '' : (moment['in'] ?? '')}`}
                  {...(landed === undefined ? {} : at(7))}
                >
                  {onWork ? (
                    <WorkRights
                      start={startRows(saved, fromResume)}
                      question={question}
                      onSave={(rows) => void saveWork(rows)}
                      onLater={again === 'work' ? keep : () => void workLater()}
                      laterWords={again === 'work' ? 'Keep my answer' : undefined}
                    />
                  ) : next === undefined ? (
                    <AnswersDone
                      heading={question}
                      saved={shown.length}
                      kept={kept}
                      left={leftForForm}
                      finishedHere={openHere && end !== 'over'}
                      landing={landed !== undefined}
                    >
                      {/* The step's main action, where the eye is once every question is done. */}
                      <div>
                        <Button
                          variant="primary"
                          onPress={() => {
                            onContinue(true);
                          }}
                        >
                          {continueWords}
                        </Button>
                      </div>
                    </AnswersDone>
                  ) : onMore ? (
                    <MoreCard
                      question={question}
                      picked={picking?.key === MORE_CARD.key ? picking.choice : undefined}
                      onPick={(choice) => void answerMore(choice)}
                      onLater={() => void moreLater()}
                    />
                  ) : next.topic === 'ethnicity' ? (
                    <GroupsCard
                      question={question}
                      ticked={tickedOf(saved)}
                      current={again === undefined ? undefined : currentOf(next.key)?.words}
                      onAnswer={(standing) => void answer(next, standing, group !== undefined)}
                      onLater={again === undefined ? () => void askLater(next) : keep}
                      laterWords={again === undefined ? undefined : 'Keep my answer'}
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
                      onAnswer={(standing) => void answer(next, standing, group !== undefined)}
                      // "Ask me each time" is everywhere else's own way to wait for a form.
                      onLater={
                        again !== undefined
                          ? keep
                          : next.topic === 'elsewhere'
                            ? undefined
                            : () => void askLater(next)
                      }
                      laterWords={again === undefined ? undefined : 'Keep my answer'}
                      onDeclineAll={group === undefined ? undefined : () => void declineAll(group)}
                    />
                  )}
                  {unsaved !== undefined && unsaved.key === key && (
                    <NotSaved step="onboarding" again={unsaved.again} />
                  )}
                </div>
              </section>
              {/* Beside the answer it's about, not at the page's foot, which the column pushes down
                  as it grows (DESIGN 6). */}
              <p className={styles['private']}>
                {lockIcon}
                Your answers stay on this device, and each is used only where a form asks for it.
              </p>
            </div>
          )}
        <div className={styles['saved']}>
          <SavedAnswers
            count={count}
            landed={landed}
            shown={shown}
            onChange={(each) => {
              moved.current = true;
              setUnsaved(undefined);
              // The answer that was just saved isn't being saved now: brought back, its card
              // shows it quietly, as said, and plays no landing again.
              setPicking(undefined);
              setAgain(each.topic === 'work' ? 'work' : standingKey(each));
            }}
          />
          {pending.length > 0 && (
            <ol className={styles['list']} aria-label="Still to answer">
              {pending.map(({ key: question, label }, index) => {
                const now = index === 0 && again === undefined;
                // The next question becomes the one asked as its card comes in, not before it.
                const arriving = now && landed !== undefined;
                return (
                  <li
                    key={question}
                    className={styles['pending']}
                    aria-current={now ? 'step' : undefined}
                  >
                    <span className={styles['toCome']} aria-hidden="true">
                      <svg viewBox="0 0 6 6">
                        <circle cx="3" cy="3" r="3" />
                      </svg>
                    </span>
                    {now ? (
                      <span className={styles['asked']}>
                        <Highlighter size="label" {...(arriving ? { sweepAt: 7 as const } : {})}>
                          {label}
                        </Highlighter>
                      </span>
                    ) : (
                      label
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <p className={styles['said']} role="status">
            {said}
          </p>
        </div>
      </div>

      {/* While a card asks, answering it is the step's main thing, so "Continue" stays quiet, a
          way out like "Skip the rest"; once every question is done, it's in the card. With
          nothing saved yet, going on is skipping them all, so "Skip the rest" is the one way
          out. */}
      {(onWork || next !== undefined) && (
        <div className={styles['actions']}>
          {shown.length > 0 && (
            <Button
              variant="secondary"
              onPress={() => {
                onContinue(!stillOpen);
              }}
            >
              {continueWords}
            </Button>
          )}
          <Button variant="link" onPress={() => void skipRest()}>
            Skip the rest
          </Button>
        </div>
      )}
    </StepPage>
  );
}
