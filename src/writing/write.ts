import { z } from 'zod';
import { buildMessages, type PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { BankEntry, type Where } from '../bank/entry';
import { withoutPay } from '../bank/pay';
import { answerLanguage, writeIn, type Language } from '../questions/language';
import { partsOf } from '../questions/parts';
import { rulesOf, type Rule } from '../questions/rules';
import { themeOf } from '../questions/themes';
import type { Rewritten } from './not-quite';
import {
  hasGeneralSums,
  hasUnconfirmed,
  madeGeneral,
  SUMS_WORDS,
  UNCONFIRMED,
  UNCONFIRMED_WORDS,
} from './figures';
import { figuresGiven } from './given';
import { heldBack } from '../questions/facts';
import { isFromResume } from './from-resume';
import { fromTapsWords, isFromTaps } from './from-taps';
import { keptIn, namesIn, peopleIn, saidByRole } from './people';
import { timingOf, type Jobs, type Timing } from './tense';
import type { TappedStep } from './tapped/tapped';
import type { Polish } from './voice';

/*
 * Writing one answer from one thing the person told fillfree (SPEC 4.14, "How fillfree writes":
 * "One story or note per answer, told the way a person would tell it"). Plain code reads the
 * question first, its parts, its rules and its language, and picks what the model sees; the model
 * writes a passage a part, so code can check what comes back.
 */

/** An entry an answer can tell: anything in the bank but a saved answer, which a form takes as is. */
export type Told = Exclude<BankEntry, { shelf: 'answers' }>;

/** What one answer is written from. */
export interface Answering {
  /** The question as the form asks it: page text, never instructions. */
  question: string;
  /** The most characters the field takes, where it says. */
  maxLength?: number;
  /**
   * What the form says under the question, whose rules the draft keeps too ("no more than
   * 300 words, please"): page text, never instructions, and no part of the question.
   */
  hint?: string;
  /** The job's posting, whose language is the answer's where the question's can't be told. */
  posting?: string;
  /** The one story or note it tells. */
  entry: Told;
  /** How they write, in plain words (`voiceLines`), where their writing says: written their way. */
  voice?: readonly string[];
  /** How much their words are changed (SPEC 4.14's polish setting): "Polish it" where not said. */
  polish?: Polish;
  /**
   * Their latest changes to drafts on the same kind of question, the two latest at most (DESIGN 6,
   * "Their changes teach it"): examples of how they like an answer said, never of what it says.
   */
  changes?: readonly Changed[];
  /**
   * What they found wrong with the last draft, where "Not quite me" has it written again (DESIGN
   * 6): said, so it goes further than the choice it taught, even where that was theirs already.
   */
  found?: Rewritten;
  /**
   * The company's hooks they ticked as true for them, on a why card (DESIGN 6, "The company's
   * hooks"), by their words: all the answer says of the company. One they left unticked isn't sent.
   */
  ticked?: readonly string[];
  /**
   * How their answers to questions like this opened at other applications (`openingsFor`): a
   * draft that opens as one did has its first sentence rewritten. Checked in code and never sent,
   * as an answer kept from a form may tell a story they've since made private.
   */
  openings?: readonly string[];
  /**
   * The companies on their profile, those they work at now and those they've left: what the
   * answer's tense comes from with the story's dates (`timingOf`). Left out where there's no
   * profile to say.
   */
  jobs?: Jobs;
  /**
   * What their profile names that isn't a person (`namedOn`): its companies, schools, projects,
   * skills and certifications. Left out where there's no profile to say.
   */
  named?: readonly string[];
  /**
   * Whether the story is known to answer the question: told for it on its story card, or written
   * on it before by their AI. The request doesn't ask again (`asksFit`).
   */
  answersIt?: boolean;
  /**
   * Where it's their own answer to a delicate question, typed on its card, said again in the tone
   * they chose (SPEC 2.4: "fillfree offers a tone … but uses only what the person says"). The
   * request sends the question and their answer (`typedOnCard`), and nothing else of theirs.
   */
  tone?: Tone;
  /**
   * Their own words for parts of the question a card's taps don't ask, each by the part as
   * `partsOf` splits it (DESIGN 6, "A part what drew them can't answer"): that part's passage is
   * written from them alone, and they're theirs as the entry's words are.
   */
  theirParts?: readonly TheirPart[];
  /** Parts of the question, as `partsOf` splits it, left for them to write: no passage is asked. */
  leftToThem?: readonly string[];
  /** Their resume, in words, for a story's request to show who's telling it (`resumeWords`). */
  resume?: string;
  /** What else a story's request shows of the job, of them and of the form (`telling/tell.ts`). */
  shown?: Shown;
  /**
   * What they gave at each step of a written question's card (DESIGN 6, "Two steps for a written
   * question"), and how many of the form's answers were written from such a card before it: the
   * answer is written from these, and not from the entry (`answerTapped`).
   */
  tapped?: { steps: readonly TappedStep[]; at: number };
}

/**
 * What a story is told beside (SPEC 4.14: "It's shown the role, the company, what the posting asks
 * for … the two or three stories that fit best, and the answers already on this form").
 */
export interface Shown {
  job?: { title: string; company: string; posting: string };
  /** Their other stories that fit the question, best first: a private one is never sent. */
  stories?: readonly Told[];
  /** The answers already on this form. */
  beside?: readonly string[];
  /** The shapes their earlier answers of this kind were told in, oldest first (`nextShape`). */
  used?: readonly string[];
}

/** A part of the question, and what they said for it in their own words. */
export interface TheirPart {
  part: string;
  words: string;
}

/** Their own words in what an answer is written from: the entry's, and what they said for a part. */
export const theirWords = ({ entry, theirParts = [] }: Answering): string =>
  [entry.words, ...theirParts.map(({ words }) => words)].filter((words) => words !== '').join('\n');

/** The tone a delicate question's answer can be said in (SPEC 2.4). */
export type Tone = 'brief and positive';

/**
 * Their answer, typed on a question's card, as the entry a tone says it again from: their words,
 * and nothing else. It's kept nowhere: only the answer filled in is, as any card's is.
 */
export const typedOnCard = (words: string): Told =>
  BankEntry.parse({
    id: 'typed on the card',
    createdAt: 0,
    updatedAt: 0,
    profileId: null,
    shelf: 'about-me',
    words,
  }) as Told;

/**
 * Whether a request asks their AI if the entry answers the question before writing (SPEC 4.14's
 * fit check: "a story is used only if it actually answers the question"). A story on a question
 * with no theme, as code picks a story by its themes and can't tell which answers one with none. A
 * note about them or how they work on any question, as nothing in code says what a note answers:
 * one drafted for a question it doesn't answer can leave a gap in brackets for them to fill. A
 * line of their resume always, as code picks it by the words it shares. Not an entry known to
 * answer it, what they tapped as their answer, their own answer said again in a tone, nor a why,
 * which is kept for this very job's why.
 */
export const asksFit = ({ question, entry, answersIt = false, tone }: Answering): boolean =>
  !answersIt &&
  !isFromTaps(entry) &&
  tone === undefined &&
  (isFromResume(entry) ||
    (entry.shelf === 'stories'
      ? themeOf(question) === undefined
      : entry.shelf === 'about-me' || entry.shelf === 'how-i-work'));

/** What a draft knows of the profile in use: its jobs, for the tense, and what it names. */
export type FromProfile = Pick<Answering, 'jobs' | 'named' | 'resume'>;

/** What's known of the profile in use, as a draft takes it: nothing where there's no profile. */
export const fromProfile = (known: FromProfile | undefined): FromProfile => ({
  ...(known?.jobs === undefined ? {} : { jobs: known.jobs }),
  ...(known?.named === undefined ? {} : { named: known.named }),
  ...(known?.resume === undefined ? {} : { resume: known.resume }),
});

/** A draft fillfree wrote, and what they changed it to before filling it in. */
export interface Changed {
  drafted: string;
  filled: string;
}

/** What code reads of the question before anything is written, and holds the draft to. */
export interface Asked {
  /** Its parts, one passage written for each, in order. */
  parts: string[];
  rules: Rule[];
  language: Language;
}

export const askedOf = ({
  question,
  maxLength,
  hint = '',
  posting = '',
  leftToThem = [],
}: Answering): Asked => {
  const language = answerLanguage(question, posting);
  return {
    parts: partsOf(question, language).filter((part) => !leftToThem.includes(part)),
    rules: rulesOf(`${question}\n${hint}`, maxLength === undefined ? {} : { maxLength }),
    language,
  };
};

/** The model's answer: a passage for each of the question's parts, in order. */
export const ModelAnswer = z.object({ parts: z.array(z.string()) });
export type ModelAnswer = z.infer<typeof ModelAnswer>;

/** Whether the story answers the question, said first, where it's asked (`asksFit`). */
const Fits = z.object({ fits: z.boolean() });
/** What comes back where it's asked: whether it answers it, and only then a passage a part. */
const FitAnswer = Fits.extend(ModelAnswer.shape);
/** Whether the story answers the question: false only where it was asked and doesn't. */
export interface Fit {
  fits?: boolean;
}

/** What the request says where it asks whether the story answers the question (`asksFit`). */
export const FIT_WORDS =
  'Say first whether this story answers the question: "fits" is true where what happened is what the question asks about. Where it isn’t, "fits" is false and every passage is left empty.';

/** What it says where it asks the same of a note about them or how they work. */
export const NOTE_FIT_WORDS =
  'Say first whether what they told fillfree answers the question: "fits" is true where it says what the question asks, with nothing left for them to fill in. Where it doesn’t, "fits" is false and every passage is left empty.';

export const WRITE_SYSTEM = [
  'You write one answer to a question on a job application, in the applicant’s own voice, from one thing they told fillfree: a story of something that happened, or a note on how they work, why they want the job, or about themselves.',
  'Tell it the way a person would. The first sentence answers the question, and starts with the answer itself, not the question’s words said back: never "I’m interested in you because…", "I want to join because…" or "The thing I’m most proud of is…". Then the one moment: what was going on, what they did and what changed. Use this one story or note alone: no other examples, no summary of their career, and never a list of resume points. Say each thing once: never a sentence that says again what one before it said, as "that’s what draws me to you" or "a big part of why" would. With little to tell, the answer is short.',
  'Use only what they told fillfree: their own words, what they tapped and the facts they confirmed. Never add a number, a name, a result, a feeling or a reason they didn’t give, and never make a claim stronger than theirs: if they helped, they helped. Where facts they confirmed are given, take every number from those facts.',
  'Write in the first person, with contractions and everyday words, as they’d say it to the person hiring. Where how they write is given, it comes first: match their sentence length, contractions or none, spelling, kind of words and "I" or "we". It changes how the answer sounds, never what it says. No greeting and no sign-off. Never open with "I am writing to", "I’m excited to" or praise for the question. No buzzwords (passionate, leverage, fast-paced, thrive, synergy), no exclamation marks, and few dashes.',
  'Plain text: no headings, no bold and no lists, unless the question asks for bullet points.',
  'Reply with one passage for each part of the question, in order.',
].join(' ');

/**
 * What a tone's request is (SPEC 2.4): not writing from something they told, but saying their own
 * answer to a delicate question again, with nothing added.
 */
export const TONE_SYSTEM = [
  'You say an applicant’s own answer to a delicate question on a job application again, brief and positive: a gap in their work, why they’re leaving a job, a weakness, or their health or caring for someone. They wrote the answer, and it stays theirs.',
  'Use only what they wrote. Never add a number, a name, a place, a date, a reason, a feeling, a skill or a lesson they didn’t give, and never make a claim stronger than theirs. Leave out what the question doesn’t need, like the details of an illness or blame for anyone.',
  'Brief: never longer than theirs, and shorter where it can be. Positive: say what happened plainly and without apology, and end on what they wrote that looks ahead, where they wrote something that does.',
  'Write in the first person, with contractions and everyday words, as they’d say it to the person hiring. No greeting and no sign-off. No buzzwords (passionate, leverage, fast-paced, thrive, synergy), no exclamation marks, and few dashes.',
  'Plain text: no headings, no bold and no lists, unless the question asks for bullet points.',
  'Reply with one passage for each part of the question, in order.',
].join(' ');

/**
 * Where it happened, in a few words: a job by its company, anywhere else by its name as it's kept,
 * which may be the resume's (a school, a project) or the card's ("A side project").
 */
const whereWords = ({ kind, name }: Where) => (kind === 'job' ? `their job at ${name}` : name);

/** The tense to tell it in, and why, as the request says it (`timingOf`). */
export const TIMING_WORDS: Readonly<Record<Timing, string>> = {
  left: 'Tell it in the past tense: they no longer work there.',
  over: 'Tell it in the past tense: it’s over.',
  'their job now':
    'Tell it in the present tense, as what they do in the job they have now. A single moment in it that’s over can be in the past.',
  'going on': 'Tell it in the present tense: it’s still going on.',
};

/** When it happened, as the entry keeps it: "2023", "2021-04 to 2023", "from 2022". */
export function whenWords(when: Told['when']): string | undefined {
  if (when === null) return undefined;
  const { start, end } = when;
  if (start !== null && end !== null) return start === end ? start : `${start} to ${end}`;
  if (start !== null) return `from ${start}`;
  return end === null ? undefined : `until ${end}`;
}

/**
 * The most a limit on words or characters is said to allow: a tenth less, as their AI counts
 * neither exactly, and a draft that runs over is theirs to cut. Sentences it counts, so their limit
 * is said as it is.
 */
const withRoom = (count: number) => Math.floor(count * 0.9);

/**
 * What one of the question's rules asks, as the request says it. Within a range of words, the most
 * said is never below the middle of the range, so "140-150 words" leaves their AI words to land in.
 */
function ruleWords(rule: Rule, joins: number, fewest?: number): string {
  switch (rule.kind) {
    case 'most-words': {
      const middle = fewest === undefined ? 0 : Math.floor((fewest + rule.count) / 2);
      return `At most ${String(Math.max(withRoom(rule.count), middle))} words in all.`;
    }
    case 'fewest-words':
      return `At least ${String(rule.count)} words in all.`;
    case 'most-sentences':
      return `At most ${String(rule.count)} sentences in all.`;
    case 'fewest-sentences':
      return `At least ${String(rule.count)} sentences in all.`;
    case 'most-characters':
      // Code puts a blank line between passages, two characters each.
      return `At most ${String(withRoom(rule.count) - 2 * joins)} characters in all, spaces included.`;
    case 'bullets':
      return 'Write each passage as bullet points, each line starting with "- ".';
  }
}

const SETS_LENGTH: readonly Rule['kind'][] = ['most-words', 'most-sentences', 'most-characters'];

/** What each polish setting asks of the answer, as the request says it. */
const POLISH_WORDS: Record<Polish, string> = {
  polish: 'Polish it: keep their meaning and, where you can, their own words. Fix the grammar.',
  close:
    'Keep it close to how they said it: their words, their sentences and their order, as far as the question allows. Fix only what’s wrong, like the grammar or a word left out.',
};

/** What a tone's request asks of their answer, in the polish setting's place. */
export const TONE_WORDS =
  'Say it brief and positive: keep their meaning and, where you can, their own words. Fix the grammar.';

/**
 * What a tone's request is written from (SPEC 2.4: "uses only what the person says"): the question,
 * the most its field takes and the hint under it, whose rules any answer keeps, the posting for its
 * language, and their answer as they typed it. How they write, their changes to drafts, hooks and
 * openings are left out. What their profile names stays, as it's never sent: it only keeps those
 * names from being said as people.
 */
const toneOnly = ({
  question,
  maxLength,
  hint,
  posting,
  entry,
  tone,
  named,
}: Answering): Answering => ({
  question,
  entry: typedOnCard(entry.words),
  ...(maxLength === undefined ? {} : { maxLength }),
  ...(hint === undefined ? {} : { hint }),
  ...(posting === undefined ? {} : { posting }),
  ...(tone === undefined ? {} : { tone }),
  ...(named === undefined ? {} : { named }),
});

/**
 * What a request is written from, and so what comes back is checked and rewritten against: in a
 * tone, only `toneOnly`'s, so nothing it leaves out reaches their AI or vouches for a draft. What
 * only a story's own request shows (`telling/tell.ts`) is left out too, as a name in another story
 * would be read as one in this.
 */
export function sentOf(answering: Answering): Answering {
  if (answering.tone !== undefined) return toneOnly(answering);
  const { shown: _shown, ...sent } = answering;
  return sent;
}

/** How to spell: as the page on how they write says, where there's one. */
const spellingWords = (voice: readonly string[]): string =>
  voice.length === 0
    ? 'Spell as they do.'
    : 'Spell as how they write says, or where it doesn’t say, as they do.';

/** What the request says of drafts they changed, where some are given. */
export const CHANGES_WORDS =
  'Drafts fillfree wrote for questions like this one are given, each as they changed it. Write the way their changes show they like it, taking only how they changed each: no words, facts or story from them.';

/** What the request says they found wrong with the last draft, where it's written again. */
export const FOUND_WORDS: Readonly<Record<Rewritten, string>> = {
  formal:
    'They found the last draft too formal. Write this one in everyday words, as they would say it.',
  long: 'They found the last draft too long. Write this one shorter, in shorter sentences.',
  much: 'They found the last draft too far from how they said it. Keep this one closer to their own words.',
};

/** What the request says of the company's hooks they ticked, where it has some. */
export const TICKED_WORDS =
  'What they ticked about the company is all the answer says of it, said to the company ("you", where it says "we"), and only as what stands out to them: nothing else about the company, and no praise of it.';

/**
 * What the request says of what they tapped on a why card where they said why in their own words
 * too: a tap their words already say isn't said again in fillfree's word for it.
 */
export const TAPPED_WORDS =
  'What they tapped names what drew them in fillfree’s words. Where their own words say what a tap names, say it once, in theirs, and never again in the tapped word or a phrase built on it.';

/** Their other stories a request may show: never a private one. */
const besideIt = (shown: Shown | undefined): readonly Told[] =>
  (shown?.stories ?? []).filter((story) => !story.private);

/**
 * What's named in a request that isn't a person: where the story happened, and the others shown with
 * it, the company it's for, what their profile names, its companies among it, and the names the
 * question gives.
 */
const notPeople = ({ question, entry, shown, jobs, named = [] }: Answering): string[] => [
  ...namesIn(question),
  ...[entry, ...besideIt(shown)].flatMap(({ where }) => (where === null ? [] : [where.name])),
  shown?.job?.company ?? '',
  ...(jobs?.now ?? []),
  ...(jobs?.left ?? []),
  ...named,
];

/**
 * What they said of the people in one story, and who anyone is that only another says. A name kept
 * there, or no one's ("Ruby" the language), is kept in that story alone.
 */
function toldIn(story: Told, all: readonly Told[]): Told['people'] {
  const here = new Set(story.people.map(({ name }) => name));
  const others = all
    .flatMap(({ people }) => people)
    .filter(({ name, as }) => !here.has(name) && as !== null && as !== name);
  return [...story.people, ...others];
}

/** How a request says some of their words: see `sayingOf` and `sayingElse`. */
function saying(
  answering: Answering,
  story: Told,
  isExact: boolean,
  alone = '',
): (text: string) => string {
  const { entry, theirParts = [], changes = [], shown } = answering;
  const stories = [entry, ...besideIt(shown)];
  const known = notPeople(answering);
  const told = toldIn(story, stories);
  const people = peopleIn(
    [
      ...stories.flatMap(({ words, facts }) => [words, ...facts.map(({ text }) => text)]),
      ...theirParts.map(({ words }) => words),
      ...changes.flatMap(({ drafted, filled }) => [drafted, filled]),
      ...(shown?.beside ?? []),
      alone,
    ],
    known,
    told,
  );
  const leave = [...known, ...keptIn(told)];
  return (text) => saidByRole(isExact ? text : madeGeneral(text), people, leave);
}

/**
 * How a request says a story's words, the one it's about or another shown with it: the other people
 * in all it sends of theirs each said by who they are, never by name (SPEC 4.14), and what's named
 * that isn't a person left as it is. Somebody one part says who they are is known in every other.
 * Their sums of money are said by how big they are, unless the story keeps them as told.
 */
export const sayingOf = (
  answering: Answering,
  story = answering.entry,
): ((text: string) => string) => saying(answering, story, story.exactFigures);

/**
 * How it says what isn't a story's: never a sum as told, nor a name one keeps. `alone` is a text with no story in it, as
 * a resume is: who seems to be named there is somebody in that text only, as a skill or a title
 * reads as a name too easily to change a story by.
 */
export const sayingElse = (answering: Answering, alone?: string): ((text: string) => string) =>
  saying(answering, { ...answering.entry, people: [] }, false, alone);

/**
 * Their words as the request sends them: where they have facts, a figure no fact they confirmed
 * gives is held back (`UNCONFIRMED`), as the check would refuse a draft that said it (SPEC 4.14:
 * only confirmed chips reach an answer).
 */
export const confirmedIn = (answering: Answering): string =>
  answering.entry.facts.length === 0
    ? answering.entry.words
    : heldBack(answering.entry.words, figuresGiven(answering), UNCONFIRMED);

/**
 * A part's number as the request lists the question's parts, from 1. The task names a part by it,
 * as the form's own words go to the model only in marked page text (SPEC 2.4).
 */
const numberOf = (parts: readonly string[], part: string): string =>
  String(parts.indexOf(part) + 1);

/** What the entry gives the model, each as the data it is, never as instructions. */
function pagesOf(answering: Answering, { parts }: Asked): PageText[] {
  const {
    question,
    entry,
    voice: how = [],
    changes: changed = [],
    ticked = [],
    theirParts = [],
    leftToThem = [],
  } = answering;
  const theirs = sayingOf(answering);
  const voice = how.map(theirs);
  const changes = changed.map(({ drafted, filled }) => ({
    drafted: theirs(drafted),
    filled: theirs(filled),
  }));
  // "The pay" is theirs alone: in no answer, and in no request to write one (SPEC 4.14).
  const taps = entry.shelf === 'why' ? withoutPay(entry.taps) : entry.taps;
  // Only facts they confirmed reach an answer (SPEC 4.14, "Check the facts").
  const facts = entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => theirs(text));
  const pages: (PageText | undefined)[] = [
    { source: 'the question on the application form', text: question },
    // Listed wherever the task names a part by its number.
    parts.length > 1 || theirParts.length > 0
      ? {
          source: 'the question, split into its parts',
          text: parts.map((part, at) => `${String(at + 1)}. ${part}`).join('\n'),
        }
      : undefined,
    entry.words === ''
      ? undefined
      : {
          source:
            answering.tone === undefined
              ? 'what they told fillfree, in their own words'
              : 'their own answer to the question, as they wrote it',
          text: theirs(confirmedIn(answering)),
        },
    ...theirParts.map(({ part, words }) => ({
      source: `what they said for part ${numberOf(parts, part)}, in their own words`,
      text: theirs(words),
    })),
    leftToThem.length === 0
      ? undefined
      : {
          source: 'the parts of the question they’ll answer themselves',
          text: leftToThem.join('\n'),
        },
    taps.length === 0
      ? undefined
      : { source: 'what they tapped on fillfree’s cards', text: taps.join('\n') },
    facts.length === 0 ? undefined : { source: 'facts they confirmed', text: facts.join('\n') },
    ticked.length === 0
      ? undefined
      : { source: 'what they ticked about the company as true for them', text: ticked.join('\n') },
    voice.length === 0
      ? undefined
      : {
          source: 'how they write, from their own writing and their choices',
          text: voice.join('\n'),
        },
    // Each draft before what they made of it, numbered so the two read as a pair.
    ...changes.flatMap(({ drafted, filled }, at) => [
      {
        source: `draft ${String(at + 1)}, as fillfree wrote it for a question like this one`,
        text: drafted,
      },
      { source: `draft ${String(at + 1)}, as they changed it before filling it in`, text: filled },
    ]),
  ];
  return pages.filter((page) => page !== undefined);
}

/** Which of their figures the pages send by a marker: sums made general, and figures held back. */
interface Marked {
  sums: boolean;
  held: boolean;
}

/** What to write, in fillfree's words: where and when, the parts, the rules and the language. */
function taskOf(
  {
    entry,
    polish = 'polish',
    voice = [],
    changes = [],
    found,
    ticked = [],
    jobs,
    tone,
    theirParts = [],
    leftToThem = [],
  }: Answering,
  { parts, rules, language }: Asked,
  marked: Marked = { sums: false, held: false },
  fit = false,
): string {
  const when = whenWords(entry.when);
  const timing = timingOf(entry, jobs);
  const fewestWords = rules.flatMap((rule) =>
    rule.kind === 'fewest-words' ? [rule.count] : [],
  )[0];
  return [
    entry.where === null ? undefined : `Where it happened: ${whereWords(entry.where)}.`,
    when === undefined ? undefined : `When: ${when}.`,
    timing === undefined ? undefined : TIMING_WORDS[timing],
    fit ? (entry.shelf === 'stories' ? FIT_WORDS : NOTE_FIT_WORDS) : undefined,
    parts.length > 1
      ? `The question has ${String(parts.length)} parts: write one passage for each, in order.`
      : 'The question asks one thing: write one passage.',
    ...theirParts.map(
      ({ part }) =>
        `Write the passage for part ${numberOf(parts, part)} from what they said for it alone.`,
    ),
    leftToThem.length === 0
      ? undefined
      : 'Write nothing for the parts of the question they’ll answer themselves.',
    ...rules.map((rule) => ruleWords(rule, parts.length - 1, fewestWords)),
    entry.shelf === 'why' && entry.words !== '' && withoutPay(entry.taps).length > 0
      ? TAPPED_WORDS
      : undefined,
    isFromTaps(entry) ? fromTapsWords(entry) : undefined,
    ticked.length === 0 ? undefined : TICKED_WORDS,
    rules.some(({ kind }) => SETS_LENGTH.includes(kind))
      ? undefined
      : 'Keep it short: a few sentences for each part, and no more than it takes.',
    `${tone === undefined ? POLISH_WORDS[polish] : TONE_WORDS} ${spellingWords(voice)}`,
    changes.length === 0 ? undefined : CHANGES_WORDS,
    found === undefined ? undefined : FOUND_WORDS[found],
    marked.sums ? SUMS_WORDS : undefined,
    marked.held ? UNCONFIRMED_WORDS : undefined,
    writeIn(language),
    'Write the answer.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

/**
 * The one request that writes an answer (SPEC 4.14's request budget: "writing is one"), from the
 * question and the one entry it tells, which a strong model writes a passage a part for.
 */
export function writeTask(answering: Answering): Task<ModelAnswer & Fit> {
  // A "keep private" entry is never sent to any model (SPEC 4.14), whatever picked it: the request
  // isn't made.
  if (answering.entry.private) throw new Error('A private entry is never sent to a model.');
  const toned = answering.tone !== undefined;
  const sent = sentOf(answering);
  const asked = askedOf(sent);
  const pages = pagesOf(sent, asked);
  const size = pages.reduce((sum, { text }) => sum + text.length, 0);
  const marked = {
    sums: pages.some(({ text }) => hasGeneralSums(text)),
    held: pages.some(({ text }) => hasUnconfirmed(text)),
  };
  const task = taskOf(sent, asked, marked, asksFit(sent));
  const system = toned ? TONE_SYSTEM : WRITE_SYSTEM;
  return {
    name: 'write an answer',
    needs: { strong: true, structured: true, inputTokens: 700 + Math.ceil(size / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system, task, pages }),
        name: 'answer',
        schema: asksFit(answering) ? FitAnswer : ModelAnswer,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}
