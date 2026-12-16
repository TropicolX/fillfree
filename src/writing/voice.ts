import { z } from 'zod';
import type { BankEntry } from '../bank/entry';
import type { Profile } from '../profiles/profile';

/*
 * How the person writes (SPEC 4.14, "A voice profile in plain words"), measured in code from their
 * own writing: how long their sentences run, whether they use contractions, which spelling, how
 * formal their words are, and whether they say "I" or "we". Each is said in plain words, with
 * their own words as examples, for settings to show as "how fillfree writes as you" and for the
 * request that writes an answer. A trait is said only where their writing shows enough of it, and
 * leans clearly one way: a guess would put words in their mouth.
 */

/** What their writing shows, each where it shows enough to say. */
export interface Voice {
  /** Their sentences' usual length: the median, in words. */
  sentences?: { words: number };
  /** Whether they use contractions, with the ones they use most, or write most out in full. */
  contractions?: { uses: boolean; like: readonly string[] };
  spelling?: { british: boolean; like: readonly string[] };
  /** Whether their words lean formal or everyday, with the ones they use most. */
  tone?: { formal: boolean; like: readonly string[] };
  /** Whom they say did it: "I", rarely "we"; "I" mostly; or "we" as often as "I". */
  self?: 'i' | 'mostly-i' | 'we';
}

/**
 * What they chose of how fillfree writes as them (DESIGN 7, Settings' "How fillfree writes as
 * you"), a trait at a time: each wins over what their writing shows, and one left out follows it.
 */
export const VoiceChoice = z.object({
  sentences: z.enum(['short', 'medium', 'long']).optional(),
  contractions: z.enum(['use', 'in-full']).optional(),
  spelling: z.enum(['british', 'american']).optional(),
  tone: z.enum(['everyday', 'formal']).optional(),
  self: z.enum(['i', 'mostly-i', 'we']).optional(),
});
export type VoiceChoice = z.infer<typeof VoiceChoice>;
export type Trait = keyof VoiceChoice;
/** The traits in the order they're said. */
const TRAITS = VoiceChoice.keyof().options;

/** Their choices with one trait chosen, or given back for fillfree to work out where it's none. */
export function withChoice<T extends Trait>(
  chosen: VoiceChoice,
  trait: T,
  value: VoiceChoice[T] | undefined,
): VoiceChoice {
  const rest = Object.fromEntries(
    Object.entries(chosen).filter(([key]) => key !== trait),
  ) as VoiceChoice;
  return value === undefined ? rest : { ...rest, [trait]: value };
}

/**
 * The traits two versions of a draft can differ in (DESIGN 6, "Two versions, the first three
 * times"), in the order fillfree asks about them: what a reader hears first, first. Spelling isn't
 * one: their resume shows it.
 */
export const CALIBRATED = ['sentences', 'contractions', 'tone', 'self'] as const;
export type Calibrated = (typeof CALIBRATED)[number];

/** Each trait's two ends, a version written at each, so the difference is heard in a few lines. */
export const ENDS = {
  sentences: [{ sentences: 'short' }, { sentences: 'long' }],
  contractions: [{ contractions: 'use' }, { contractions: 'in-full' }],
  tone: [{ tone: 'everyday' }, { tone: 'formal' }],
  self: [{ self: 'i' }, { self: 'we' }],
} as const satisfies Record<Calibrated, readonly [VoiceChoice, VoiceChoice]>;

/**
 * The trait two versions differ in: the first fillfree neither found in their writing nor was
 * told, else the first it found at one of its ends that they haven't chosen, which a pick confirms
 * or turns. A middle it found (medium sentences, "I" mostly) stays as found, as neither end would
 * confirm it; so there's none where every trait left is chosen or a middle.
 */
export function toCalibrate(voice: Voice, chosen: VoiceChoice): Calibrated | undefined {
  const found = foundIn(voice);
  const open = CALIBRATED.filter((trait) => chosen[trait] === undefined);
  const atAnEnd = (trait: Calibrated): boolean => {
    const ends: readonly VoiceChoice[] = ENDS[trait];
    return ends.some((end) => end[trait] === found[trait]);
  };
  return open.find((trait) => found[trait] === undefined) ?? open.find(atAnEnd);
}

/** How much fillfree changes their words (SPEC 4.14's polish setting): "Polish it" until they say. */
export const POLISHES = ['polish', 'close'] as const;
export type Polish = (typeof POLISHES)[number];

/** The most words a short sentence has, and a medium one. */
const SHORT = 12;
const MEDIUM = 20;

/** The fewest sentences that say how long theirs run. */
const FEWEST_SENTENCES = 5;
/** The fewest times a trait is seen, either way, before it's said. */
const FEWEST_CONTRACTIONS = 3;
const FEWEST_SPELLINGS = 2;
const FEWEST_TONE_WORDS = 2;
const FEWEST_SELVES = 5;

/** A contraction: a pronoun's ("I’m", "we’d", "it’s") or a "not" ("didn’t"); never a possessive. */
const CONTRACTED =
  /\b(?:i|you|we|they|he|she|it|that|there|what|let)['’](?:m|re|ve|ll|d|s)\b|\b[a-z]+n['’]t\b/gi;
/** What a contraction says in full, where a word follows, so it could have been one. */
const IN_FULL =
  /\b(?:i am|do not|does not|did not|is not|are not|was not|were not|cannot|will not|would not|could not|should not|have not|has not|it is|that is|we are|they are|you are)\b(?=\s+[a-z])/gi;

/** What can come before a stem in one word: "reorganised", "unrecognised", "mislabelled". */
const PREFIX = '(?:re|un|de|dis|mis|pre|co|over|under)?';

/**
 * Spellings that tell British from American, each as the two patterns: lower case only, so a name
 * ("Harbour Ferries") isn't counted. Words spelt alike in both ("analysis", "rigorous", "promise")
 * aren't here.
 */
const SPELLINGS: readonly (readonly [RegExp, RegExp])[] = [
  // organise, organisation; organize, organization.
  ...[
    'organi',
    'reali',
    'recogni',
    'prioriti',
    'speciali',
    'summari',
    'emphasi',
    'minimi',
    'maximi',
    'optimi',
    'standardi',
    'apologi',
    'authori',
    'categori',
    'customi',
    'finali',
    'utili',
    'visuali',
    'moderni',
    'centrali',
    'personali',
    'critici',
    'memori',
    'normali',
    'stabili',
  ].map(
    (stem) =>
      [
        new RegExp(`\\b${PREFIX}${stem}s(?:e|ed|es|ing|ation|ations|er|ers)\\b`, 'g'),
        new RegExp(`\\b${PREFIX}${stem}z(?:e|ed|es|ing|ation|ations|er|ers)\\b`, 'g'),
      ] as const,
  ),
  [
    new RegExp(`\\b${PREFIX}analys(?:e|ed|ing)\\b`, 'g'),
    new RegExp(`\\b${PREFIX}analyz(?:e|ed|es|ing|er|ers)\\b`, 'g'),
  ],
  // colour, behaviour; color, behavior.
  ...[
    'colo',
    'behavio',
    'favo',
    'hono',
    'labo',
    'neighbo',
    'harbo',
    'humo',
    'flavo',
    'rumo',
    'endeavo',
    'savo',
    'odo',
  ].map(
    (stem) =>
      [
        new RegExp(`\\b${PREFIX}${stem}ur(?:s|ed|ing|ite|ites|able|ful|al|hood)?\\b`, 'g'),
        new RegExp(`\\b${PREFIX}${stem}r(?:s|ed|ing|ite|ites|able|ful|al|hood)?\\b`, 'g'),
      ] as const,
  ),
  // centre, theatre; center, theater.
  ...['cent', 'theat', 'fib', 'calib'].map(
    (stem) =>
      [
        new RegExp(`\\b${PREFIX}${stem}re(?:s|d)?\\b`, 'g'),
        new RegExp(`\\b${PREFIX}${stem}er(?:s|ed)?\\b`, 'g'),
      ] as const,
  ),
  // travelled, modelling; traveled, modeling.
  ...['trave', 'mode', 'labe', 'leve', 'fue', 'signa', 'counse'].map(
    (stem) =>
      [
        new RegExp(`\\b${PREFIX}${stem}ll(?:ed|ing|er|ers|or|ors)\\b`, 'g'),
        new RegExp(`\\b${PREFIX}${stem}l(?:ed|ing|er|ers|or|ors)\\b`, 'g'),
      ] as const,
  ),
  ...['defen', 'offen', 'preten'].map(
    (stem) => [new RegExp(`\\b${stem}ces?\\b`, 'g'), new RegExp(`\\b${stem}ses?\\b`, 'g')] as const,
  ),
  [/\bcatalogues?\b/g, /\bcatalogs?\b/g],
  [/\benrol(?:s|ment|ments)?\b/g, /\benroll(?:s|ment|ments)?\b/g],
  [/\bfulfil(?:s|ment)?\b/g, /\bfulfill(?:s|ment)?\b/g],
  [/\bjudgements?\b/g, /\bjudgments?\b/g],
  [/\bgrey\b/g, /\bgray\b/g],
  // Spelt one way in British alone: American has the other word for it, or the same one.
  [/\bprogrammes?\b/g, /(?!)/g],
  [/\bpractis(?:e|ed|es|ing)\b/g, /(?!)/g],
  [/\bwhilst\b/g, /(?!)/g],
];

/** Each side's spellings as one pattern, so they're found in the order they were written. */
const BRITISH = new RegExp(SPELLINGS.map(([one]) => one.source).join('|'), 'g');
const AMERICAN = new RegExp(SPELLINGS.map(([, other]) => other.source).join('|'), 'g');

/** Words that lean formal, and words that lean everyday, as written. */
const FORMAL =
  /\b(?:furthermore|moreover|therefore|thus|hence|whereby|utili[sz](?:e|ed|es|ing)|commenc(?:e|ed|es|ing)|facilitat(?:e|ed|es|ing)|regarding|in order to|subsequently|prior to|additionally|consequently|nevertheless|aforementioned|pursuant)\b/gi;
const EVERYDAY =
  /\b(?:pretty|really|a lot|lots of|loads|kind of|sort of|stuff|gonna|okay|basically|honestly|a bit|got)\b/gi;

/** Their writing as sentences: split at a stop or a new line, each with a word in it. */
const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /\p{L}/u.test(sentence));

/**
 * A piece of their writing as its spelling is counted, a sentence at a time: the first word in
 * lower case where the next word is, as a bullet starts ("Organised the refit"), but not where both
 * are capitalised, as a name is ("Harbour Ferries hired me").
 */
const forSpelling = (text: string): string[] =>
  sentencesOf(text).map((sentence) =>
    sentence.replace(/^\p{Lu}(?=\p{Ll}*\s+\p{Ll})/u, (first) => first.toLowerCase()),
  );

const wordsIn = (sentence: string): number =>
  sentence.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/** Each match in their writing, as they wrote it: lower case but "I", with a curly apostrophe. */
const found = (writing: readonly string[], pattern: RegExp): string[] =>
  writing.flatMap((text) =>
    [...text.matchAll(pattern)].map(([match]) =>
      match
        .toLowerCase()
        .replace(/'/g, '’')
        .replace(/^i(?=[’ ])/, 'I'),
    ),
  );

/** The ones seen most, most first, and the first seen first where as many. */
function commonest(seen: readonly string[], most = 2): string[] {
  const counts = new Map<string, number>();
  for (const each of seen) counts.set(each, (counts.get(each) ?? 0) + 1);
  return [...counts]
    .sort(([, one], [, other]) => other - one)
    .slice(0, most)
    .map(([word]) => word);
}

/** Which way their writing leans, where it's seen enough: two to one, or it doesn't say. */
function leans(one: number, other: number, fewest: number): boolean | undefined {
  if (one + other < fewest) return undefined;
  if (one >= 2 * other) return true;
  return other >= 2 * one ? false : undefined;
}

/** The fewest words a saved answer has to say how they write: a shorter one is a fact, not writing. */
const FEWEST_ANSWER_WORDS = 8;

/**
 * Their own writing, each piece apart: the resume's summaries (the profile's own, each job's and
 * each project's, but not its bullets, which aren't sentences), and what they told fillfree under
 * the profile in use: stories, notes, and saved answers long enough to be writing. A "keep
 * private" entry stays out: it's theirs alone. What they filled in where they changed a draft
 * (`changed`, under the profile in use) is theirs too, where it's long enough to be writing.
 */
export function writingOf(
  profile: Profile | undefined,
  entries: readonly BankEntry[],
  changed: readonly string[] = [],
): string[] {
  const resume =
    profile === undefined
      ? []
      : [
          profile.summary,
          ...profile.experience.map(({ summary }) => summary),
          ...profile.projects.map(({ summary }) => summary),
        ];
  const told = entries
    .filter(
      (entry) =>
        !entry.private &&
        (entry.profileId === null || entry.profileId === profile?.id) &&
        (entry.shelf !== 'answers' || wordsIn(entry.words) >= FEWEST_ANSWER_WORDS),
    )
    .map(({ words }) => words);
  const edited = changed.filter((words) => wordsIn(words) >= FEWEST_ANSWER_WORDS);
  return [...resume, ...told, ...edited].filter((text) => text.trim() !== '');
}

/** The middle of some numbers. */
function median(numbers: readonly number[]): number {
  const sorted = [...numbers].sort((one, other) => one - other);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

/**
 * The resume's bullets under the profile in use: each job's, each project's and each school's. They
 * aren't sentences, so they say nothing of how long theirs run or how they sound, but they're
 * spelt as the resume is (SPEC 4.14's polish setting: "follow their resume's spelling").
 */
export function bulletsOf(profile: Profile | undefined): string[] {
  if (profile === undefined) return [];
  return [...profile.experience, ...profile.projects, ...profile.education].flatMap(
    ({ highlights }) => highlights,
  );
}

/**
 * How they write, from their writing under the profile in use, what they told fillfree and what
 * they made of drafts they changed, with the resume's bullets counted for its spelling too.
 */
export const voiceFor = (
  profile: Profile | undefined,
  entries: readonly BankEntry[],
  changed: readonly string[] = [],
): Voice => voiceOf(writingOf(profile, entries, changed), bulletsOf(profile));

/**
 * How they write, from their own writing: each a piece they wrote (a summary, a story, an answer).
 * `spelt` is more of theirs that's counted for spelling alone, such as the resume's bullets.
 */
export function voiceOf(writing: readonly string[], spelt: readonly string[] = []): Voice {
  const voice: Voice = {};

  const lengths = writing
    .flatMap(sentencesOf)
    .map(wordsIn)
    .filter((words) => words > 1);
  if (lengths.length >= FEWEST_SENTENCES) voice.sentences = { words: median(lengths) };

  const contracted = found(writing, CONTRACTED);
  const inFull = found(writing, IN_FULL);
  const uses = leans(contracted.length, inFull.length, FEWEST_CONTRACTIONS);
  if (uses !== undefined) {
    voice.contractions = { uses, like: commonest(uses ? contracted : inFull) };
  }

  const spelling = [...writing, ...spelt].flatMap(forSpelling);
  const british = found(spelling, BRITISH);
  const american = found(spelling, AMERICAN);
  const isBritish = leans(british.length, american.length, FEWEST_SPELLINGS);
  if (isBritish !== undefined) {
    voice.spelling = { british: isBritish, like: commonest(isBritish ? british : american) };
  }

  const formal = found(writing, FORMAL);
  const everyday = found(writing, EVERYDAY);
  const isFormal = leans(formal.length, everyday.length, FEWEST_TONE_WORDS);
  if (isFormal !== undefined) {
    voice.tone = { formal: isFormal, like: commonest(isFormal ? formal : everyday) };
  }

  const i = writing.flatMap((text) => text.match(/\bI\b/g) ?? []).length;
  const we = writing.flatMap((text) => text.match(/\b[Ww]e\b/g) ?? []).length;
  if (i + we >= FEWEST_SELVES) {
    const share = we / (i + we);
    voice.self = share >= 0.5 ? 'we' : share >= 0.2 ? 'mostly-i' : 'i';
  }

  return voice;
}

/**
 * What answers and letters are written with until their writing shows it or they choose: every
 * request's rules ask for contractions and everyday words, and say nothing of the rest.
 */
export const UNTIL_KNOWN: VoiceChoice = { contractions: 'use', tone: 'everyday' };

/** What their writing shows, in a choice's terms: what settings lights where they haven't chosen. */
export function foundIn({ sentences, contractions, spelling, tone, self }: Voice): VoiceChoice {
  const found: VoiceChoice = {};
  if (sentences !== undefined) {
    found.sentences =
      sentences.words <= SHORT ? 'short' : sentences.words <= MEDIUM ? 'medium' : 'long';
  }
  if (contractions !== undefined) found.contractions = contractions.uses ? 'use' : 'in-full';
  if (spelling !== undefined) found.spelling = spelling.british ? 'british' : 'american';
  if (tone !== undefined) found.tone = tone.formal ? 'formal' : 'everyday';
  if (self !== undefined) found.self = self;
  return found;
}

/** Some of their words, quoted and joined: “I’m” and “didn’t”. */
export const quoted = (words: readonly string[]): string =>
  new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(words.map((word) => `“${word}”`));

const SENTENCES = { short: 'Short', medium: 'Medium', long: 'Long' } as const;
/** A sentence length as a range, where it's their choice and not what was measured. */
const RANGES = {
  short: `${String(SHORT)} words or fewer`,
  medium: `${String(SHORT + 1)} to ${String(MEDIUM)} words`,
  long: `more than ${String(MEDIUM)} words`,
} as const;
const SELVES = {
  i: 'Says “I”, rarely “we”.',
  'mostly-i': 'Says “I” mostly, and “we” for the team.',
  we: 'Says “we” as often as “I”, or more.',
} as const;

/**
 * How they write in plain words, a line a trait, as settings show it and the request sends it:
 * their choice where they made one, else what their writing shows. Their own words are examples
 * only where the line is what their writing shows: against a choice they'd contradict it. No line
 * names anyone, so it reads the same to them and to their AI. A trait `leaving` has no line, as
 * where two versions differ in it.
 */
export function voiceLines(voice: Voice, chosen: VoiceChoice = {}, leaving?: Trait): string[] {
  const found = foundIn(voice);
  /** Whether a trait's line is what was measured: not chosen, or chosen as their writing shows. */
  const measured = (trait: Trait): boolean =>
    chosen[trait] === undefined || chosen[trait] === found[trait];
  /** Their words as examples, where they fit the line. */
  const like = (trait: Trait, words: readonly string[] = []): string =>
    !measured(trait) || words.length === 0 ? '' : `, like ${quoted(words)}`;

  const sentences = chosen.sentences ?? found.sentences;
  const contractions = chosen.contractions ?? found.contractions;
  const spelling = chosen.spelling ?? found.spelling;
  const tone = chosen.tone ?? found.tone;
  const self = chosen.self ?? found.self;
  const lines: Record<Trait, string> = {
    sentences:
      sentences === undefined
        ? ''
        : `${SENTENCES[sentences]} sentences, ${
            measured('sentences') && voice.sentences !== undefined
              ? `about ${String(voice.sentences.words)} words each`
              : RANGES[sentences]
          }.`,
    contractions:
      contractions === undefined
        ? ''
        : `${contractions === 'use' ? 'Uses contractions' : 'Writes words out in full'}${like('contractions', voice.contractions?.like)}.`,
    spelling:
      spelling === undefined
        ? ''
        : `${spelling === 'british' ? 'British' : 'American'} spelling${like('spelling', voice.spelling?.like)}.`,
    tone:
      tone === undefined
        ? ''
        : `${tone === 'formal' ? 'Formal' : 'Everyday'} words${like('tone', voice.tone?.like)}.`,
    self: self === undefined ? '' : SELVES[self],
  };
  return TRAITS.filter((trait) => trait !== leaving)
    .map((trait) => lines[trait])
    .filter((line) => line !== '');
}
