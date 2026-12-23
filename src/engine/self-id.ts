import { answerWords, type EthnicGroup, type Standing, type StandingTopic } from '../bank/standing';
import type { Field, FieldOption } from '../page/snapshot/fields';
import type { NeverGuessed } from './classify';
import {
  askedIn,
  fit,
  fitYesNo,
  isPlaceholder,
  OPTION_KINDS,
  optionSaying,
  plain,
  type Fit,
} from './fit';

/*
 * The self-ID questions a form asks, answered from what the person saved on "answer once" and
 * fitted to the form's own options by code alone (SPEC 2.3, 2.4). An answer goes to the one
 * option that says it; where several do, or none, the question is the person's.
 */

/** The self-ID questions a saved answer can answer. */
const ANSWERED = new Set<NeverGuessed>([
  'gender',
  'transgender',
  'ethnicity',
  'sexual-orientation',
  'lgbtq',
  'religion',
  'pronouns',
  'disability',
  'veteran-status',
]);

/** Whether a saved answer can answer a never-guessed question about who the person is. */
export const isSelfIdAnswered = (topic: NeverGuessed): boolean => ANSWERED.has(topic);

/** How an answer reads among a form's options: as the whole label, or within a longer one. */
interface Reading {
  exact: RegExp;
  within: RegExp;
}

/** An answer read by its words, any of them: the whole label, or a word in a longer one. */
const said = (words: string): Reading => ({
  exact: new RegExp(`^(?:${words})$`),
  within: new RegExp(`\\b(?:${words})\\b`),
});

/** Declining to answer, as forms word it, in compared text ("don't" is "don t"). */
const DECLINE =
  /\b(prefer not|decline|don t (wish|want)|do not (wish|want)|choose not|rather not|not to (say|answer|disclose|specify|self identify))\b/;

/**
 * How each answer picked from a list reads among a form's options, by its question. "Prefer not
 * to say" is any way of declining (`declined`).
 */
const READS: Readonly<Partial<Record<Standing['topic'], Readonly<Record<string, Reading>>>>> = {
  gender: {
    woman: { exact: /^(woman|female|f)$/, within: /\b(woman|female)\b/ },
    man: { exact: /^(man|male|m)$/, within: /\b(man|male)\b/ },
    'non-binary': said('non binary'),
  },
  orientation: {
    straight: said('straight|heterosexual'),
    gay: said('gay'),
    lesbian: said('lesbian'),
    bisexual: said('bisexual|bi'),
    queer: said('queer'),
    asexual: said('asexual'),
    pansexual: said('pansexual|pan'),
  },
  religion: {
    // "None" only as the whole label: "None of the above" isn't it.
    none: {
      exact: /^(none|no religion( or belief)?|not religious)$/,
      within: /\b(no religion|not religious|no religious (belief|affiliation))\b/,
    },
    christian: said('christian|christianity'),
    muslim: said('muslim|islam|islamic'),
    hindu: said('hindu|hinduism'),
    jewish: said('jewish|judaism'),
    buddhist: said('buddhist|buddhism'),
    sikh: said('sikh|sikhism'),
  },
  // "She/her/hers" is "she her hers"; "She/they" is neither she/her nor they/them.
  pronouns: {
    she: { exact: /^she( her( hers)?)?$/, within: /\bshe her\b/ },
    he: { exact: /^he( him( his)?)?$/, within: /\bhe him\b/ },
    they: { exact: /^they( them( theirs)?)?$/, within: /\bthey them\b/ },
  },
};

/** Yes and no to a status, when the options don't start with "yes" or "no". */
const STATUS: Readonly<Record<'disability' | 'veteran' | 'transgender', Record<string, RegExp>>> = {
  disability: {
    yes: /\bi (have|had) a disability\b/,
    no: /\bi (do not|don t) have a disability\b/,
  },
  // A veteran, as "answer once" asks it; never a protected veteran, which is narrower. Not a
  // veteran is not one of any kind, but "I am a veteran, but not a protected one"
  // is someone else's answer.
  veteran: {
    yes: /^(?!.*\bnot\b).*\bi am a veteran\b/,
    no: /^(?!.*\bi am a veteran\b).*\bnot a (protected )?veteran\b/,
  },
  transgender: {
    yes: /^(?!.*\b(not|non|cis|cisgender)\b).*\b(trans|transgender)\b/,
    no: /\b(cis|cisgender|not trans(gender)?|non trans(gender)?)\b/,
  },
};

type Status = keyof typeof STATUS;

/**
 * Whether a field asks if a veteran is a protected one, in its question or its choices. Being a
 * veteran doesn't say: a form asking that asks them, in a list or a text field alike.
 */
const asksProtected = (field: Field) =>
  [askedIn(field), ...field.options.map((option) => option.label)].some((text) =>
    /\bprotected\b/.test(plain(text)),
  );

const optionFit = (option: FieldOption | undefined): Fit | undefined =>
  option === undefined ? undefined : { kind: 'option', option, sure: true };

/** Boxes of a "tick all that apply" group to tick, where there are any. */
const ticksFit = (options: readonly FieldOption[] | undefined): Fit | undefined =>
  options === undefined || options.length === 0
    ? undefined
    : { kind: 'ticks', options: [...options], sure: true };

/**
 * "Prefer not to say", fitted: any way of declining in a list, the one box that declines in a
 * "tick all that apply" group, or the words in a text field.
 */
function declined(field: Field): Fit | undefined {
  if (OPTION_KINDS.has(field.kind)) return optionFit(optionSaying(field, DECLINE, DECLINE));
  if (field.kind === 'checkboxes') {
    const box = optionSaying(field, DECLINE, DECLINE);
    return ticksFit(box === undefined ? undefined : [box]);
  }
  return fit(field, 'Prefer not to say');
}

/**
 * An answer picked from a list, fitted: its words in a text field, its option in a list, or its
 * one box in a "tick all that apply" group, as the one answer they saved is all they said. A yes
 * or no to a status is an option starting with the word, or one saying it.
 */
function picked(field: Field, answer: Standing, status?: Status): Fit | undefined {
  const choice = answer.choice;
  if (choice === 'not-say') return declined(field);
  if (status === 'veteran' && choice === 'yes' && asksProtected(field)) return undefined;
  const boxes = field.kind === 'checkboxes';
  if (!boxes && !OPTION_KINDS.has(field.kind)) return fit(field, answerWords(answer));
  const one = (option: FieldOption | undefined) =>
    boxes ? ticksFit(option === undefined ? undefined : [option]) : optionFit(option);
  if (status !== undefined && (choice === 'yes' || choice === 'no')) {
    const byWord = fitYesNo(field, choice === 'yes');
    if (byWord !== undefined) return byWord;
    const pattern = STATUS[status][choice];
    return one(pattern === undefined ? undefined : optionSaying(field, pattern, pattern));
  }
  const reads = READS[answer.topic]?.[choice];
  return one(reads === undefined ? undefined : optionSaying(field, reads.exact, reads.within));
}

/** A yes, a no or "prefer not to say", fitted as a status is. */
const yesNoOrDecline = (field: Field, choice: 'yes' | 'no' | 'not-say'): Fit | undefined =>
  choice === 'not-say' ? declined(field) : fitYesNo(field, choice === 'yes');

/** Saying someone isn't Hispanic or Latino, in compared text. */
const NOT_HISPANIC = /\b(not|non) (hispanic|latin[oaxe])( or (hispanic|latin[oaxe]))?\b/g;

/** How each group reads among a form's options, once "not Hispanic or Latino" is taken out. */
const GROUPS: Readonly<Record<EthnicGroup, Reading>> = {
  asian: said('asian|asian american'),
  // "North African" is the Middle East and North Africa's, not Black or African.
  black: {
    exact: /^(black|african|black or african( american)?|african american|black african)$/,
    within: /\bblack\b|(?<!north )\bafrican\b/,
  },
  hispanic: said('hispanic|latino|latina|latinx|latine|hispanic or latin[oaxe]'),
  indigenous: said(
    [
      'indigenous',
      'american indian',
      'alaska native',
      'native american',
      'first nations?',
      'aboriginal',
      'torres strait islander',
    ].join('|'),
  ),
  mena: said('middle eastern|middle east|north african|mena|arab|swana'),
  pacific: said('pacific islanders?|native hawaiian|pasifika'),
  white: said('white|caucasian'),
};

/** An option for more than one group. */
const MIXED = said(
  'two or more( races)?|2 or more( races)?|multiracial|multi racial|mixed|biracial',
);

/** Whether a question is about being a person of colour, which no group answers for them. */
const OF_COLOUR = new RegExp(
  [
    /\b(person|people) of colou?r\b/.source,
    /\b(bipoc|poc)\b/.source,
    /\b(ethnic|racial|visible|underrepresented) minorit(y|ies)\b/.source,
  ].join('|'),
);

/** A list's options as compared, "not Hispanic or Latino" apart. */
interface Compared {
  option: FieldOption;
  /** The label without "not Hispanic or Latino". */
  label: string;
  notHispanic: boolean;
}

function compared(field: Field): Compared[] {
  return field.options
    .filter((option) => !isPlaceholder(option))
    .map((option) => {
      const label = plain(option.label);
      return {
        option,
        label: label.replace(NOT_HISPANIC, ' ').replace(/\s+/g, ' ').trim(),
        notHispanic: label.replace(NOT_HISPANIC, '') !== label,
      };
    });
}

/** The options a reading finds: those that are it whole, else those that hold it. */
function saying(options: readonly Compared[], reads: Reading): Compared[] {
  for (const pattern of [reads.exact, reads.within]) {
    const found = options.filter(({ label }) => label !== '' && pattern.test(label));
    if (found.length > 0) return found;
  }
  return [];
}

/** Whether words name Hispanic or Latino. */
const namesHispanic = (text: string) => /\b(hispanic|latin[oaxe])\b/.test(text);

/**
 * Whether a question asks if they're Hispanic or Latino on its own: its question names that group
 * and no other, nor race ("Race / ethnicity (e.g. White, Hispanic, Asian)" asks for the groups),
 * and no option names another group; or an option is "not Hispanic or Latino" and nothing else.
 * The question is the field's own label where that names the group, so a section's heading over
 * it ("Race & Ethnicity") doesn't count; else its group's. Its hint isn't read: a form may define
 * every group there.
 */
function asksHispanic(field: Field, options: readonly Compared[]): boolean {
  if (options.some(({ label, notHispanic }) => notHispanic && label === '')) return true;
  const label = plain(field.label);
  const question = namesHispanic(label) ? label : plain(field.group);
  const others = (Object.keys(GROUPS) as EthnicGroup[]).filter((group) => group !== 'hispanic');
  return (
    namesHispanic(question) &&
    !/\b(race|races|racial)\b/.test(question) &&
    !others.some((group) => GROUPS[group].within.test(question)) &&
    !others.some((group) => saying(options, GROUPS[group]).length > 0)
  );
}

/**
 * The groups picked, fitted to a list of a form's own: one group to its option, two or more to
 * an option for more than one, or the one option they all come to (in a list where every group
 * but Hispanic or Latino says "not Hispanic or Latino", that's Hispanic or Latino). An option
 * saying "not Hispanic or Latino" fits only someone who isn't. Hispanic or Latino counts only
 * where the list names it: else it's asked on its own. Nothing where a group has no option, or
 * several (a form that splits it), or the groups come to several options.
 */
function groupsOption(field: Field, groups: readonly EthnicGroup[]): FieldOption | undefined {
  const options = compared(field);
  const hispanic = groups.includes('hispanic');
  const open = options.filter(({ notHispanic }) => !(hispanic && notHispanic));
  const named = saying(options, GROUPS.hispanic).length > 0;
  const here = groups.filter((group) => group !== 'hispanic' || named);
  if (here.length === 0) return undefined;
  if (here.length > 1) {
    const mixed = saying(open, MIXED);
    if (mixed.length > 0) return mixed.length === 1 ? mixed[0]?.option : undefined;
  }
  const chosen = new Set<FieldOption>();
  for (const group of here) {
    const all = saying(options, GROUPS[group]);
    const theirs = all.filter((each) => open.includes(each));
    if (all.length === 0 || theirs.length > 1) return undefined;
    if (theirs[0] !== undefined) chosen.add(theirs[0].option);
  }
  return chosen.size === 1 ? [...chosen][0] : undefined;
}

/**
 * The groups picked, as a "tick all that apply" group's boxes in the page's order: each group's
 * own box, Hispanic or Latino only where the form names it. Nothing where a group has no box, or
 * several.
 */
function groupBoxes(field: Field, groups: readonly EthnicGroup[]): FieldOption[] | undefined {
  const options = compared(field);
  const hispanic = groups.includes('hispanic');
  const open = options.filter(({ notHispanic }) => !(hispanic && notHispanic));
  const named = saying(options, GROUPS.hispanic).length > 0;
  const boxes = new Set<FieldOption>();
  for (const group of groups.filter((each) => each !== 'hispanic' || named)) {
    const [box, ...more] = saying(open, GROUPS[group]);
    if (box === undefined || more.length > 0) return undefined;
    boxes.add(box.option);
  }
  return field.options.filter((option) => boxes.has(option));
}

type EthnicityAnswer = Extract<Standing, { topic: 'ethnicity' }>;

/**
 * Ethnicity fitted: a decline to any way of declining; whether they're Hispanic or Latino by
 * whether that group is picked; the groups to a list's options (`groupsOption`) or, in words, to
 * a text field. A question about being a person of colour is always theirs.
 */
function ethnicityFit(field: Field, answer: EthnicityAnswer): Fit | undefined {
  if (OF_COLOUR.test(plain(askedIn(field)))) return undefined;
  const groups = answer.groups;
  if (groups === undefined) return declined(field);
  if (field.kind === 'checkboxes') return ticksFit(groupBoxes(field, groups));
  const options = compared(field);
  if (asksHispanic(field, options)) {
    const yes = groups.includes('hispanic');
    const byWord = fitYesNo(field, yes);
    if (byWord !== undefined || !OPTION_KINDS.has(field.kind)) return byWord;
    const [one, ...more] = yes
      ? saying(options, GROUPS.hispanic).filter(({ notHispanic }) => !notHispanic)
      : options.filter(({ label, notHispanic }) => notHispanic && label === '');
    return optionFit(more.length === 0 ? one?.option : undefined);
  }
  if (!OPTION_KINDS.has(field.kind)) return fit(field, answerWords(answer));
  return optionFit(groupsOption(field, groups));
}

/** Whether a question about ethnicity asks if they're Hispanic or Latino, in words. */
function ethnicityWords(field: Field, answer: EthnicityAnswer): string | undefined {
  if (OF_COLOUR.test(plain(askedIn(field)))) return undefined;
  if (answer.groups !== undefined && asksHispanic(field, compared(field))) {
    return answer.groups.includes('hispanic') ? 'Yes' : 'No';
  }
  return answerWords(answer);
}

/**
 * Whether they count themselves LGBTQ+, from their sexual orientation and whether they're
 * transgender: yes for gay, lesbian, bisexual, queer or pansexual, or transgender; no for
 * straight and not transgender; "prefer not to say" where they declined either; else nothing, for
 * them to say, as asexual alone doesn't.
 */
function lgbtqChoice(saved: readonly Standing[]): 'yes' | 'no' | 'not-say' | undefined {
  const orientation = saved.find((each) => each.topic === 'orientation')?.choice;
  const transgender = savedFor('transgender', saved)?.choice;
  const queer = ['gay', 'lesbian', 'bisexual', 'queer', 'pansexual'];
  if (transgender === 'yes' || (orientation !== undefined && queer.includes(orientation))) {
    return 'yes';
  }
  if (orientation === undefined) return undefined;
  if (orientation === 'straight' && transgender === 'no') return 'no';
  if (orientation === 'not-say' || transgender === 'not-say') return 'not-say';
  return undefined;
}

const LGBTQ_WORDS = { yes: 'Yes', no: 'No', 'not-say': 'Prefer not to say' } as const;

/** Which saved answer a self-ID question is answered by. */
const topicOf: Partial<Record<NeverGuessed, Standing['topic']>> = {
  gender: 'gender',
  ethnicity: 'ethnicity',
  'sexual-orientation': 'orientation',
  religion: 'religion',
  pronouns: 'pronouns',
  disability: 'disability',
  'veteran-status': 'veteran',
};

/**
 * The saved answer a self-ID question is answered by, where one is. Whether they're transgender
 * is their own answer, else "prefer not to say" to their gender declines it too; their gender
 * itself says nothing about it.
 */
function savedFor(topic: NeverGuessed, saved: readonly Standing[]): Standing | undefined {
  if (topic === 'transgender') {
    const own = saved.find((each) => each.topic === 'transgender');
    const gender = saved.find((each) => each.topic === 'gender');
    return own ?? (gender?.choice === 'not-say' ? gender : undefined);
  }
  return saved.find((each) => each.topic === topicOf[topic]);
}

/** A self-ID question's saved answer, in words, for the person to see before a list opens. */
export function selfIdWords(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): string | undefined {
  if (topic === 'lgbtq') {
    const choice = lgbtqChoice(saved);
    return choice === undefined ? undefined : LGBTQ_WORDS[choice];
  }
  const answer = savedFor(topic, saved);
  if (answer?.topic === 'ethnicity') return ethnicityWords(field, answer);
  return answer === undefined ? undefined : answerWords(answer);
}

/**
 * The "answer once" question whose saved answer could fill a self-ID field, which a queue asks on
 * its card before its runs. None for being LGBTQ+, which takes two answers, nor for being a person
 * of colour, which no group answers.
 */
export function selfIdCardOf(field: Field, topic: NeverGuessed): StandingTopic | undefined {
  if (topic === 'transgender') return 'transgender';
  if (topic === 'ethnicity' && OF_COLOUR.test(plain(askedIn(field)))) return undefined;
  return topicOf[topic];
}

/**
 * Whether one of a list's choices could say a self-ID question's saved answer: one is saved, and
 * it's not a veteran's for a question about a protected veteran, nor ethnicity for one about being
 * a person of colour.
 */
export function selfIdCouldTake(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): boolean {
  if (topic === 'lgbtq') return lgbtqChoice(saved) !== undefined;
  const answer = savedFor(topic, saved);
  if (answer === undefined) return false;
  if (answer.topic === 'veteran') return answer.choice !== 'yes' || !asksProtected(field);
  if (answer.topic === 'ethnicity') return !OF_COLOUR.test(plain(askedIn(field)));
  return true;
}

/**
 * A self-ID question answered from what the person saved, as they chose to say it: gender, being
 * transgender, ethnicity (and whether they're Hispanic or Latino), sexual orientation and being
 * LGBTQ+, religion, pronouns, disability and veteran status. Nothing when none is saved or no one
 * option says it.
 */
export function selfIdFit(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): Fit | undefined {
  if (field.locked) return undefined;
  if (topic === 'lgbtq') {
    const choice = lgbtqChoice(saved);
    return choice === undefined ? undefined : yesNoOrDecline(field, choice);
  }
  const answer = savedFor(topic, saved);
  if (answer === undefined) return undefined;
  if (answer.topic === 'ethnicity') return ethnicityFit(field, answer);
  // A gender group to tick all that apply, from someone who said they're trans: their gender's
  // box alone isn't all that applies, so the group is theirs.
  if (
    field.kind === 'checkboxes' &&
    answer.topic === 'gender' &&
    savedFor('transgender', saved)?.choice === 'yes'
  ) {
    return undefined;
  }
  const status =
    answer.topic === 'disability' || answer.topic === 'veteran' || answer.topic === 'transgender'
      ? answer.topic
      : undefined;
  return picked(field, answer, status);
}
