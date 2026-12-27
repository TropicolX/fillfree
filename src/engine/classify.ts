import type { Field, FieldKind } from '../page/snapshot/fields';
import { asksHowHeard } from '../questions/heard';
import { languageOf } from '../questions/language';
import { askedFor, asksElse } from './asks-for';
import { fileAsked } from './file-asked';
import { NEVER_GUESSED_WORDINGS } from './never-guessed-languages';
import {
  asksEmail,
  DETAILS_ELSEWHERE,
  isAboutThem,
  isEntryElsewhere,
  nameAsked,
  SOMEONE_ELSEWHERE,
} from './profile-languages';
import { yearsAsked } from './years';

/**
 * A part of a job or a school asked about in a numbered group (`entries.ts`). The plan gives these
 * from the field's group; the classifier never does.
 */
export const ENTRY_TOPICS = ['work-history', 'education-history'] as const;

/** The fields code fills from the profile by itself, with no model call (SPEC 2.3). */
export const PROFILE_TOPICS = [
  'first-name',
  'last-name',
  'full-name',
  'email',
  'phone',
  // The phone's country calling code, asked apart from its number: "Phone country code".
  'phone-code',
  'location',
  'city',
  'region',
  'country',
  'postal-code',
  'address',
  'linkedin',
  'github',
  'portfolio',
  'website',
  'current-company',
  'current-title',
  // The job they're in, or else the one they left last: "most recent employer".
  'latest-company',
  'latest-title',
  'school',
  'degree',
  'field-of-study',
  'graduation-date',
  ...ENTRY_TOPICS,
  'resume',
  'cover-letter',
] as const;

/**
 * The questions fillfree never guesses (SPEC 2.4, with 4.14's wider list): a saved answer fills
 * one, or the person does. No model is asked to answer them.
 */
export const NEVER_GUESSED = [
  'work-authorization',
  'visa-sponsorship',
  'salary',
  'relocation',
  'start-date',
  'gender',
  'transgender',
  'ethnicity',
  'sexual-orientation',
  'lgbtq',
  'religion',
  'pronouns',
  'disability',
  'accommodation',
  'veteran-status',
  'age',
  'criminal-record',
  'background-check',
  'drug-test',
  'security-clearance',
  'non-compete',
  'ai-use',
  'employment-gap',
  'reason-for-leaving',
  'weakness',
  'health-caregiving',
] as const;

export type ProfileTopic = (typeof PROFILE_TOPICS)[number];
export type NeverGuessed = (typeof NEVER_GUESSED)[number];

/**
 * The questions whose answers are the person's alone to tell: who they are (gender and being
 * transgender, ethnicity, sexual orientation and being LGBTQ+, religion, pronouns, disability and
 * what they need for it, veteran status), their age, a criminal record, and their health or what
 * they care for. What these hold is never shown to an AI.
 */
export const PRIVATE_TOPICS = [
  'gender',
  'transgender',
  'ethnicity',
  'sexual-orientation',
  'lgbtq',
  'religion',
  'pronouns',
  'disability',
  'accommodation',
  'veteran-status',
  'age',
  'criminal-record',
  'health-caregiving',
] as const satisfies readonly NeverGuessed[];

/** Whether what a topic's question holds is the person's alone to tell (`PRIVATE_TOPICS`). */
export const isPrivate = (topic: string): boolean =>
  (PRIVATE_TOPICS as readonly string[]).includes(topic);

/**
 * What a field asks for; "how-heard" is where they found the job, which code answers from where
 * fillfree did (SPEC 4.14); "years" their years with a skill, or of work, which code answers from
 * the resume's dates (`years.ts`); "question" is an open one a draft can answer, "unknown"
 * anything else.
 */
export type Topic =
  ProfileTopic | NeverGuessed | 'how-heard' | 'years' | 'worked-here' | 'question' | 'unknown';

export interface Classification {
  topic: Topic;
  /** Filled only from a saved answer, or by the person (SPEC 2.4). */
  neverGuessed: boolean;
}

/**
 * How one topic is asked: the topic, and each way of wording it as a pattern of its own, so a new
 * wording is a line added and never an edit to a long pattern that already matches something.
 * Each wording has a question it matches in `question-set.ts`, and `classify.set.test.ts` runs
 * that whole set, so a wording added here can't change what another question is read as unseen.
 */
type Asked<T extends Topic> = readonly [topic: T, wordings: readonly RegExp[]];

/** The first topic, in a table's order, one of whose wordings is in the words. */
const askedIn = <T extends Topic>(table: readonly Asked<T>[], words: string): T | undefined =>
  table.find(([, wordings]) => wordings.some((wording) => wording.test(words)))?.[0];

/**
 * Leaving their job: "leave" or "quit" with their job after it, or nothing. "What motivates you to
 * leave your comfort zone?" and "your plan to leave a legacy" ask something else.
 */
const LEAVE_THEIR_JOB = String.raw`(leave|quit)(?=\s*([?.!,;:*(]|$)| (your|the|my) ((current|last|previous|present) )?(job|role|position|employer|company|team|work)\b)`;

/** The person asked, up to the verb: "do you", "would you ideally like to", "are you looking to". */
const ASKED_OF_YOU = (() => {
  const how = String.raw`( (currently|now|typically|usually|actually|ideally|really))?`;
  const want = String.raw`( (want|like|expect|hope|need|wish|prefer|hoping|looking|expecting) to)?`;
  return `(do|did|would|will|are|were) you${how}${want}${how}`;
})();
/**
 * What can follow "earn" or "make" where it's pay: nothing, a time, or the job itself. After anything
 * else it isn't money ("earn our customers' trust", "make decisions"), or not from the job ("earn
 * through volunteering", "earn from your studies").
 */
const THEN_PAY = (() => {
  const job = String.raw`(this|the|your|my|a|an)( \w+)? (role|job|position|work|contract)`;
  return String.raw`(?=\s*([?.,;:(]|$)| (now|today|currently|right now|here|per|an? (year|month|week|day|hour)|(in|at|from|for) ${job})\b)`;
})();

/**
 * How each never-guessed question is asked, checked before anything else, so a profile word in one
 * ("phone number for your background check") can't hide it. In English; other languages follow
 * (`NEVER_GUESSED_ELSEWHERE`). Their order is the order they're tried in: the first topic with a
 * wording in the words is the one.
 */
export const NEVER_GUESSED_ASKED: readonly Asked<NeverGuessed>[] = [
  // Whether AI wrote the application, not experience with AI: "did you use AI to write this?"
  [
    'ai-use',
    [
      /\b(use[ds]?|using|help of|generated|written)\b.*\b(ai|a\.i\.|artificial intelligence|chatgpt|gpt|generative)\b.*\b(appl(y|ying|ication)|answers?|responses?|this|cover letter|resume|cv)\b/,
      /\b(ai|chatgpt)[- ](generated|written)\b/,
    ],
  ],
  ['criminal-record', [/\b(criminal|convicted|conviction|felony|misdemeanou?r|offence|offense)\b/]],
  ['background-check', [/\bbackground (check|screening|investigation)\b/]],
  ['drug-test', [/\bdrug (test|screen)/]],
  ['security-clearance', [/\b(security )?clearance\b/]],
  ['non-compete', [/\bnon[- ]?compete\b/, /\brestrictive covenants?\b/]],
  [
    'employment-gap',
    [/\bgaps? in (your )?(employment|work history|career|resume|cv)\b/, /\bemployment gaps?\b/],
  ],
  [
    'reason-for-leaving',
    [
      /\breasons? for leaving\b/,
      /\bleaving your (current|last|previous)\b/,
      // Wanting or deciding to leave, changing jobs or looking for a new one: "Why do you want to
      // leave Northwind?", "What made you decide to leave?", "Why are you looking for a new role?".
      // Not considering this job, looking at it, a new challenge in it, a new career or where they'd
      // go: "What made you consider Northwind?", "Why are you looking for a new challenge?", "Why
      // are you switching careers to logistics?" and "What is your reason for the move to London?"
      // are why they're applying, or where they'd live. And only they leave: "Why do you think
      // customers leave a product?" asks about someone else.
      /\bwhy (do|would|did|have|are|were) you( (want|wish|plan|intend|hope|need|decide|decided|choose|chose|wanting|planning|hoping|looking|deciding|choosing))?( to)? (leave|leaving|left|quit|quitting|(move|moving) on(?! (to|into)\b))\b/,
      /\bwhat (made|makes|prompted|prompts|led|leads|caused|causes|is (making|prompting|leading|causing)) you (to |decide to )?(leave|quit|move on(?! (to|into)\b)|look for (a |an )?(new|another|different) (jobs?|roles?|positions?|opportunit(y|ies)|employers?|compan(y|ies))|(change|switch) (jobs|employers|companies))\b/,
      // What moves them to leave, and their decision to: their job or nothing after "leave".
      new RegExp(
        String.raw`\bwhat (motivates|motivated|drives|drove|pushes|pushed|is (motivating|driving|pushing)) you (to |decide to )?(${LEAVE_THEIR_JOB}|move on(?! (to|into)\b)|look for (a |an )?(new|another|different) (jobs?|roles?|positions?|opportunit(y|ies)|employers?|compan(y|ies))|(change|switch) (jobs|employers|companies))\b`,
      ),
      new RegExp(
        String.raw`\byour (decision|choice|wish|plan) to (${LEAVE_THEIR_JOB}|move on(?! (to|into)\b))\b`,
      ),
      /\b(why (do|would|did|have|are|were) you( (want|wish|plan|intend|hope|need|decide|decided|choose|chose|wanting|planning|hoping|looking|deciding|choosing))?( to)?|why are you (interested in|thinking (of|about)|considering)|reasons? for) (chang(e|ing)|switch(ing)?) (jobs|employers|companies|roles(?! (to|into|within)\b))\b/,
      /\b(reasons?|motivation) for (the |a |this |your )?(job )?(change|move|switch)\b(?! (to|into)\b)/,
      /\bwhy (are|were) you (looking for|searching for|seeking|open to)\b[^?.]{0,20}\b(new|another|other|different) (jobs?|roles?|positions?|opportunit(y|ies)|employers?|compan(y|ies))\b/,
    ],
  ],
  ['weakness', [/\bweakness(es)?\b/]],
  [
    'health-caregiving',
    [
      /\b(health|medical) (condition|issue|problem|need)s?\b/,
      /\bcar(ing|er) responsibilit/,
      /\bcaregiv/,
    ],
  ],
  [
    'visa-sponsorship',
    [
      /\bsponsor(s|ship|ed|ing)?\b/,
      // Not Swedish's "visa", to show ("visa upp", "visa oss"): no English visa is followed by these.
      /\bvisa\b(?! (upp|oss|att|hur|vad|på|dig|er|ett|en|din|ditt|dina)(?![a-zåäö]))/,
    ],
  ],
  [
    // Citizenship too: a legal fact like the rest, never taken from where a resume says they live.
    'work-authorization',
    [
      /\bauthori[sz](ed|ation) to work\b/,
      /\bright to work\b/,
      /\beligib(le|ility) to work\b/,
      /\blegally (able|allowed|permitted|authori[sz]ed)\b/,
      /\bwork permit\b/,
      /\bwork authori[sz]ation\b/,
      /\bcitizen(ship)?\b/,
      /\bnationality\b/,
    ],
  ],
  [
    'salary',
    [
      // Salary, compensation and remuneration are HR's and payroll's too: not in an HR term
      // ("compensation and benefits", "salary benchmarking", "workers' compensation").
      /(?<!(workers['’]?|workmen['’]s|executive|deferred|unemployment) )\b(salary|compensation|remuneration)\b(?! ((and|&) benefits|analysts?|managers?|specialists?|consultants?|partners?|teams?|functions?|strateg(y|ies)|planning|plans?|programs?|programmes?|design|structures?|philosoph(y|ies)|benchmark(s|ing)?|surveys?|data|committees?|cycles?|reviews?|polic(y|ies)|administration|models?|frameworks?|bands?|practices|budgets?|scales?|grades?|reports?)\b)/,
      // Pay all the same where the question makes it the person's: after "your", starting the
      // label, or before "do you" ("Desired salary band", "your compensation and benefits
      // package", "What salary band are you targeting?"), or with a word that asks for an amount
      // ("your expectations regarding salary and benefits", "the minimum … you would accept").
      /\byour( \w+)? (salary|compensation|remuneration)\b|^[^a-z]*((current|desired|expected|previous|minimum)( \w+)? )?(salary|compensation|remuneration)\b|\b(salary|compensation|remuneration)( \w+){0,2} (are|do|would|will) you\b/,
      /\b(expectations?|requirements?|expect|accept|looking for|targeting|seeking|minimum)\b.*\b(salary|compensation|remuneration)\b|\b(salary|compensation|remuneration)\b.*\b(expectations?|requirements?|expect|accept|looking for|targeting|seeking|minimum)\b/,
      /\b(pay expectations?|expected pay|desired pay|pay range|hourly rate|day rate|ctc)\b/,
      // Pay asked with a verb and no word for it: "How much do you earn now?", "What would you like
      // to be paid?". Not what's earned or made that isn't money.
      new RegExp(String.raw`\b(how much|what) ${ASKED_OF_YOU}( (be|get|being|getting))? paid\b`),
      new RegExp(String.raw`\b(how much|what) ${ASKED_OF_YOU} (earn|earning)\b${THEN_PAY}`),
      new RegExp(String.raw`\bhow much ${ASKED_OF_YOU} (make|making)\b${THEN_PAY}`),
      // Income, earnings and wages are finance's, a company's and HR's too ("fixed income",
      // "annual earnings", "wage and hour"): pay after "your", or where the label starts with
      // them and a word of pay ("Current earnings", "Wage expectations"), as a company's income
      // takes those words too ("the expected income from this launch").
      /\byour( (current|expected|desired|previous|annual|monthly|yearly|hourly|base|target|gross|net|last)){0,2} (income|earnings|wages?)\b(?! (calls?|releases?|reports?|statements?|tax|growth|per share|estimates?|forecasts?|guidance))/,
      /^[^a-z]*((current|expected|desired|previous)( (annual|monthly|yearly|hourly|base|target|gross|net))? (income|earnings|wages?)|(income|earnings|wages?) (expectations?|requirements?))\b(?! (calls?|releases?|reports?|statements?|tax|growth|per share|estimates?|forecasts?|guidance))/,
    ],
  ],
  ['relocation', [/\breloca(te|tion|ting)\b/, /\b(willing|open) to move\b/]],
  [
    'start-date',
    [
      /\bstart date\b/,
      /\b(earliest|available|availability) (date )?to start\b/,
      /\bwhen (can|could|would) you start\b/,
      /\bnotice period\b/,
      /\bavailab(le|ility) to (start|begin|join)\b/,
      // All a label says, or how it starts: a date a product is available from isn't theirs. A date
      // for anything but the work itself is another date: an interview's, a call's.
      /^(earliest )?(available from|date available|available (start )?date|availability date)\b(?! (for|to) (?!(the |this )?(role|position|job|work|employment|start|begin|join)\b))(?!.*\b(interviews?|calls?|chat|meeting|assessment)\b)/,
    ],
  ],
  ['sexual-orientation', [/\bsexual orientation\b/]],
  // Whether they count themselves part of it, which isn't their orientation alone: "Do you
  // identify as a member of the 2SLGBTQIA+ community?"
  ['lgbtq', [/\b(2s)?lgbt/]],
  ['pronouns', [/\bpronouns?\b/]],
  // Before gender, whose words it holds: "Are you a person of transgender experience?"
  ['transgender', [/\btransgender\b/, /\btrans (person|people|man|woman|experience)\b/]],
  ['gender', [/\bgender\b/, /\bsex\b/]],
  [
    'ethnicity',
    [
      /\b(race|races|racial|ethnicity|ethnicities|ethnic|hispanic|latin[oaxe])\b/,
      /\b(person|people) of colou?r\b/,
      /\bbipoc\b/,
    ],
  ],
  // "Religion or belief", as British forms ask it, and in the languages that share the word.
  ['religion', [/\breligi(on|ons|ous|ón|ão|one|e)\b/]],
  ['disability', [/\bdisabilit(y|ies)\b/, /\bdisabled\b/]],
  // What they'd need at the interview, for health or a disability. Without "reasonable", only the
  // plural accommodation counts, as one is somewhere to live or stay in British English: "Do you
  // need accommodation?" asks about relocating, and "accommodation for the interview" is a hotel.
  [
    'accommodation',
    [
      /\breasonable (accommodations?|adjustments?)\b/,
      /\b(accommodations|adjustments?) (during|for|in|to) (the |our |your |any )?(interview|hiring|recruitment|application|selection|assessment)/,
      /\b(need|require|request)s? (any )?(accommodations|adjustments)\b/,
      /\b(accommodations|adjustments) (that )?you (may |might |will )?(need|require)\b/,
    ],
  ],
  ['veteran-status', [/\bveteran\b/, /\bmilitary (service|status)\b/, /\barmed forces\b/]],
  [
    'age',
    [
      /\bage\b/,
      /\bdate of birth\b/,
      /\bbirth ?date\b/,
      /\bhow old\b/,
      /\b(over|at least|older than|under) (the age of )?1[68]\b/,
      /\b1[68] (years|or older)\b/,
    ],
  ],
];

/**
 * The never-guessed questions as forms in other languages ask them (`never-guessed-languages.ts`),
 * in the English table's order of topics, and read after it.
 */
export const NEVER_GUESSED_ELSEWHERE: readonly Asked<NeverGuessed>[] = NEVER_GUESSED_ASKED.map(
  ([topic]) => [topic, NEVER_GUESSED_WORDINGS.flatMap((wordings) => wordings[topic] ?? [])],
);

/**
 * Whether a field asks in a language other than English: its question holds another language's
 * never-guessed wording ("Geschlecht"), or else its words, its hint's too, are in another language.
 * The wording first, as no wording of another language is an English word, and a long hint in
 * English could outvote a short question. Such a question is the person's, never
 * a saved answer's (SPEC 2.4: "or stop and ask"). A saved answer is in English words, fitted to
 * English choices, and read in another language a question could turn it over: "Können Sie ohne
 * Visa-Sponsoring arbeiten?" has sponsorship's words and asks the opposite.
 */
export function askedInAnotherLanguage(field: Field): boolean {
  if (askedIn(NEVER_GUESSED_ELSEWHERE, `${field.label} ${field.group}`.toLowerCase())) return true;
  return (languageOf([field.label, field.group, field.hint].join(' ')) ?? 'en') !== 'en';
}

/** A major that was studied, not a word for a big one: "major retailers", "a major challenge". */
const MAJOR =
  /\bmajor\b(?! (?!(and|are|at|did|do|field|from|if|in|is|of|or|subject|was|were|you)\b)[a-z])/;

/** How each profile field is asked, in order: email before address, a city before a name. */
export const PROFILE_ASKED: readonly Asked<ProfileTopic>[] = [
  ['email', [/\be-?mail\b/]],
  ['linkedin', [/\blinked ?in\b/]],
  ['github', [/\bgit ?hub\b/]],
  // Of their own work, not one they looked after: "what size portfolio have you managed?".
  ['portfolio', [/\bportfolio\b(?!.*\bmanag)/]],
  ['website', [/\b(website|web site|personal site|homepage|url)\b/]],
  ['phone', [/\b(phone|mobile|telephone)\b/, /\bcell\b(?! (?!(phone|number|no)\b)[a-z])/]],
  // The whole name, before its parts: "First and Last Name" in one box asks for both, and read
  // as the last name it took only that (a real Ashby form).
  [
    'full-name',
    [
      /^((full|your|legal|complete)\s+)*name$/,
      /\b(first|given|fore)( ?name)?\s*(and|&|\+|\/|,)\s*(last|family|sur) ?name\b/,
      /\b(last|family|sur) ?name\s*(and|&|\+|\/|,)\s*(first|given|fore) ?name\b/,
      /\bname \((first|given)\b.*\b(last|family)\b/,
    ],
  ],
  ['first-name', [/\b(first|given|fore) ?name\b/]],
  ['last-name', [/\b(last|family|sur) ?name\b/]],
  // A whole address in one box, though the city and the postcode it takes in are named after it.
  ['address', [/\b(full|complete|home|mailing|residential) address\b/, /\bwhat is your address\b/]],
  ['postal-code', [/\b(zip|postal|post) ?code\b/, /\bpostcode\b/]],
  // Where they are, asked in one line, and before the city, since "City, State" asks for both.
  // Only their own place: "Preferred location" and "Office location" ask which of the employer's.
  // With a postcode in the same line it's more than the place, and is read as the city.
  [
    'location',
    [
      /^(your )?(current )?location$/,
      /^where (are you|do you) (currently )?(based|located|live|living|reside)\??$/,
      /^(your |current )?(city|town)\b[^a-z]{1,3}(and |or )?(state|province|region|country)\b(?!.*\b(zip|post(al)? ?code)\b)/,
    ],
  ],
  ['city', [/\b(city|town)\b/]],
  // Before the region, since "Country/Region" asks for the country, and not
  // "country code", the phone's dial code.
  ['country', [/\bcountry\b(?! (code|dial))/]],
  // Not "state" as a verb: "state your reason for applying".
  [
    'region',
    [
      /\b(province|region|county)\b/,
      /(?<!\bplease )\bstate\b(?!\s+(your|the|why|how|what|any|if|whether|briefly|clearly)\b)/,
    ],
  ],
  // Not its second or third line.
  ['address', [/\baddress\b(?!\s*(line\s*)?[23]\b)/]],
  // Before the current one's, so "current or most recent company" takes the job they left last
  // where they're in none.
  ['latest-company', [/\b(most recent|latest) (company|employer|organi[sz]ation)\b/]],
  ['latest-title', [/\b(most recent|latest) (job |role )?(title|position|role)\b/]],
  ['current-company', [/\b(current|present) (company|employer|organi[sz]ation)\b/]],
  ['current-title', [/\b(current|present) (job |role )?(title|position|role)\b/]],
  ['field-of-study', [/\b(field of study|discipline|area of study)\b/, MAJOR]],
  // Only with a date's words: "graduate degree" is a degree.
  [
    'graduation-date',
    [
      /(?<!\bpost-)\bgraduation\b/,
      /\bgraduat(ed|e|ing) (on|in|date|year|when)\b/,
      /\bwhen did you graduate\b/,
    ],
  ],
  ['degree', [/(?<!\bto (what|which|some|a) )\bdegree\b(?! of\b)/, /\bqualification\b/]],
  ['school', [/\b(school|university|college|institution)\b/]],
];

/** The same, only where a question asks for the field, not where it has the words in passing. */
const PROFILE_ASKED_FOR: readonly Asked<ProfileTopic>[] = PROFILE_ASKED.map(([topic, wordings]) => [
  topic,
  wordings.map(askedFor),
]);

/** The autocomplete tokens a page can set (HTML's autofill names), and what each asks for. */
const TOKENS: Readonly<Record<string, Topic>> = {
  'given-name': 'first-name',
  'family-name': 'last-name',
  name: 'full-name',
  email: 'email',
  tel: 'phone',
  'tel-national': 'phone',
  // Parts of a phone number: not the whole number, and a dial code isn't the country. Unknown, and
  // the label isn't read for them either.
  'tel-country-code': 'phone-code',
  'tel-area-code': 'unknown',
  'tel-local': 'unknown',
  'tel-local-prefix': 'unknown',
  'tel-local-suffix': 'unknown',
  'tel-extension': 'unknown',
  // The address's further lines, a district, a middle name or a nickname: none is a profile value.
  'address-line2': 'unknown',
  'address-line3': 'unknown',
  'address-level3': 'unknown',
  'address-level4': 'unknown',
  'additional-name': 'unknown',
  nickname: 'unknown',
  username: 'unknown',
  'new-password': 'unknown',
  'current-password': 'unknown',
  'one-time-code': 'unknown',
  // "Mr" or "Ms" says a gender: never guessed.
  'honorific-prefix': 'gender',
  'address-level2': 'city',
  'address-level1': 'region',
  country: 'country',
  'country-name': 'country',
  'postal-code': 'postal-code',
  'street-address': 'address',
  'address-line1': 'address',
  organization: 'current-company',
  'organization-title': 'current-title',
  url: 'website',
  bday: 'age',
  'bday-day': 'age',
  'bday-month': 'age',
  'bday-year': 'age',
  sex: 'gender',
};

export const isNeverGuessed = (topic: Topic): topic is NeverGuessed =>
  (NEVER_GUESSED as readonly string[]).includes(topic);

/**
 * The never-guessed questions that ask for an account, where a tone helps say it (SPEC 2.4: "For
 * the delicate ones, fillfree offers a tone"): a gap, leaving, a weakness, health or caring. Not a
 * criminal record, an account best given as it is, nor whether AI was used, which fillfree never
 * answers for them.
 */
export const DELICATE: readonly NeverGuessed[] = [
  'employment-gap',
  'reason-for-leaving',
  'weakness',
  'health-caregiving',
];

export const isDelicate = (topic: Topic): boolean =>
  (DELICATE as readonly string[]).includes(topic);

/** The topic a page's autocomplete names: its last token, past any section or address group. */
function byToken(autocomplete: string | undefined): Topic | undefined {
  const token = autocomplete?.trim().toLowerCase().split(/\s+/).at(-1);
  return token === undefined ? undefined : TOKENS[token];
}

/** A question to answer in words: a long field, or a question in a sentence. */
const isOpen = (field: Field, asked: string) =>
  field.kind === 'longText' ||
  (field.kind === 'text' && asked.endsWith('?') && asked.split(/\s+/).length >= 4);

/**
 * The kinds of field a profile value goes in: words, a pick from a list, a date. Never a yes or no,
 * so "do you have a degree?" as two radio buttons isn't the degree, and never a long answer, so
 * "state why you want to join us" isn't an address.
 */
const PROFILE_KINDS: ReadonlySet<FieldKind> = new Set([
  'text',
  'email',
  'tel',
  'url',
  'number',
  'date',
  'month',
  'select',
  'combobox',
  'listbox',
  'editable',
]);

/**
 * A question answered yes or no, or with how: "do you have experience running email campaigns?" asks
 * about email, not for it. "What is your email address?" asks for it.
 */
const NOT_ASKING_FOR =
  /^(how|do|does|did|am|are|is|was|were|have|has|had|will|would|can|could|should|may|might|shall)\b/;

/**
 * Words that ask for something other than the person's own current value, though they name a
 * profile field: a part of a phone number or the kind of phone it is ("Phone Device Type"), an
 * address's second or third line, a past or a second name, address or job, a middle name or a
 * nickname, where they were born, high school, a password. The type's fallback
 * doesn't apply either: a phone extension isn't the phone. An open question with one of these
 * words is still a question.
 */
const NOT_THE_VALUE =
  /\b(country|dial(l?ing)?|area)\s+(phone\s+)?code\b|\bphone\s+(country\s+)?code\b|\b(phone|device|number)\s+type\b|\btype\s+of\s+(phone|device|number)\b|\bext(ension)?\b|\baddress[^a-z0-9]*(line\s*)?[23]\b|\b(previous|former|prior|past|maiden|alternate|alternative|secondary|second|middle)\b|\bnick ?names?\b|\bbirth\b|\bhigh school\b|\bpassword\b/;

/** A phone's country calling code: "Phone country code", "Country code", "Dialling code". */
const DIAL_CODE =
  /^(?:(?:phone|mobile|telephone)\s+)?(?:country(?:\s+calling)?|dial(?:l?ing)?)\s+(?:phone\s+)?code$|^phone\s+(?:country\s+)?code$/;

/**
 * "Without sponsorship", however it's put: from "without" to the first word of sponsorship after
 * it, in the same clause ("without requiring H-1B sponsorship", "without being sponsored",
 * "without needing an employer to sponsor me").
 */
const WITHOUT_SPONSORSHIP = /\bwithout\b[^,;]*?\bsponsor\w*/g;

/**
 * Whether a question asks if they may work without sponsorship, however the work is put ("are
 * you legally authorized to work", "the right to work", "can you work", "authorized for
 * employment"): the right to work, where yes means no sponsorship is needed. It has sponsorship's
 * words, so it's read before every table, or the answer would turn over: "Yes, I need
 * sponsorship" read as "Yes, I'm authorised without it". Only its first sentence counts,
 * and only where sponsorship isn't asked about once "without sponsorship" is taken out: "Will you
 * require sponsorship? Select No if you can work without it" asks for sponsorship.
 */
export function asksWorkWithout(asked: string): boolean {
  const first = asked.split('?')[0] ?? '';
  if (!/\b(work|working|employment|employed)\b.*\bwithout\b.*\bsponsor/.test(first)) return false;
  return !/\bsponsor/.test(first.replace(WITHOUT_SPONSORSHIP, ' '));
}

/**
 * The kinds of field a years question is answered in: a number, a range from a list, a yes or
 * no. Never a long answer, where "my years with radar" is something to tell.
 */
const YEARS_KINDS: ReadonlySet<FieldKind> = new Set([
  'text',
  'number',
  'select',
  'choice',
  'combobox',
  'listbox',
  'checkbox',
  'switch',
]);

/** What a job or a school has of its own as well as the person. */
const AN_ENTRY_HAS: ReadonlySet<ProfileTopic> = new Set([
  'full-name',
  'first-name',
  'last-name',
  'email',
  'phone',
  'website',
  'location',
  'city',
  'region',
  'country',
  'postal-code',
  'address',
]);

/** What a field's own type says it takes, when its words don't say. */
const KIND_TOPICS: Partial<Record<FieldKind, ProfileTopic>> = { email: 'email', tel: 'phone' };

/**
 * How a question asks whether they work or have worked somewhere: "Have you ever worked for…",
 * "Are you currently, or have you previously, worked at…", "Have you been employed by…". Not
 * "worked with", which is using something: "Have you worked with its plugin API?"
 */
const WORKED_THERE =
  /\b(have|had|are|were) you\b.*\b(worked (for|at)|been (employed|engaged|contracted)|consulted for|employed by)\b|\bcurrently work(s|ing)? (for|at)\b|\bare you an? (current or )?former\b/;

/**
 * Others a question about working somewhere can ask about with them, whose answer their resume
 * doesn't give: "Are you or any of your relatives currently employed by…".
 */
const WORKED_OTHERS =
  /\b(relatives?|(your|a|any) family|family members?|immediate family|spouse|domestic partner|friends?|anyone|anybody|someone|somebody|household|related to)\b/;

/** Fields that ask it with choices: a yes or a no picked. */
const WORKED_KINDS: ReadonlySet<FieldKind> = new Set(['select', 'choice', 'combobox', 'listbox']);

/**
 * A field about someone other than the person applying: an emergency contact, a reference, a
 * manager, whoever referred them, a colleague they know there ("please give their full name"). The
 * person's own details never go in one.
 */
const SOMEONE_ELSE =
  /\b(emergency|references?|referees?|referr(al|er|ed|ing)|next of kin|supervisor|manager|spouse|partner|parent|guardian|recruiter|their( [a-z]+){0,4} name|name of the( [a-z]+)? (employee|associate|colleague|person))\b/;

/**
 * What a field asks for. The never-guessed questions are checked first, by what the field and its
 * group ask, then by the page's autocomplete token. A field about someone else is never the
 * person's. Then the page's token for anything else; a file is the resume or the cover letter only
 * when it says so, and never one the site asks for to fill its own form from; then the profile
 * fields, by what they ask or else by their type, in a field of a kind that takes one; then an open
 * question; else unknown. Reading too much as never guessed is the safe side: it only means the
 * person is asked. `form` is the fields it's among, as half of a name can say so only beside the
 * other ("First", "Last").
 */
export function classify(field: Field, form: readonly Field[] = []): Classification {
  const asked = wordsOf(field);
  // A name's other half is asked in the same group: someone else's name has one of its own.
  const beside = form.filter(({ group }) => group === field.group).map(wordsOf);
  const topic = topicOf(field, asked, `${asked} ${field.group.toLowerCase()}`, beside);
  return { topic, neverGuessed: isNeverGuessed(topic) };
}

/**
 * The profile's topic some words ask for, read with a bracketed aside's brackets as spaces where
 * they name none as they stand, as the aside's words can be the ones that say it: "your current
 * (or most recent) company". The aside is never dropped: "Legal name (if different)" asks only
 * on a condition.
 */
function profileAsked(asked: string): ProfileTopic | undefined {
  const topic =
    askedIn(PROFILE_ASKED_FOR, asked) ??
    (asked.includes('(')
      ? askedIn(PROFILE_ASKED_FOR, asked.replace(/\s*[()]\s*/g, ' ').trim())
      : undefined);
  return topic !== undefined && asksElse(topic, asked) ? undefined : topic;
}

/** What a field asks, less a colon or a mark after it: "Name:" asks for the name. */
const wordsOf = ({ label }: Field) =>
  label
    .toLowerCase()
    .trim()
    .replace(/[\s:*]+$/, '');

function topicOf(field: Field, asked: string, context: string, labels: readonly string[]): Topic {
  if (asksWorkWithout(asked)) return 'work-authorization';
  const never = askedIn(NEVER_GUESSED_ASKED, context) ?? askedIn(NEVER_GUESSED_ELSEWHERE, context);
  if (never !== undefined) return never;
  const token = byToken(field.limits.autocomplete);
  if (token !== undefined && isNeverGuessed(token)) return token;
  // Before someone else's: its options can name a referral.
  if (asksHowHeard(asked)) return 'how-heard';
  if (SOMEONE_ELSE.test(context) || SOMEONE_ELSEWHERE.test(context)) {
    return isOpen(field, asked) ? 'question' : 'unknown';
  }
  if (token !== undefined) return token;
  if (field.kind === 'file') {
    // By its own label where that says which file, else by its group's question: a file input's
    // own label can be only its button's word, as Greenhouse's newer form has "Attach" for it,
    // inside a group "Resume/CV". A group that names both
    // files ("Documents: resume and cover letter") doesn't decide for a label that says one.
    return fileAsked(asked) ?? fileAsked(field.group.toLowerCase()) ?? 'unknown';
  }
  // Whether they work or have worked somewhere, asked as a choice: which company it names is the
  // plan's to check (`worked-here.ts`), as "a government agency" is asked about the same way.
  if (WORKED_KINDS.has(field.kind) && WORKED_THERE.test(asked) && !WORKED_OTHERS.test(asked)) {
    return 'worked-here';
  }
  // Years with a skill, or of work, where the question says which: before the profile's topics,
  // as "years of experience with GitHub" asks about GitHub, not for it. Read in its own case, as
  // the skill's case matters (`years.ts`).
  if (
    YEARS_KINDS.has(field.kind) &&
    /\byears?\b/.test(asked) &&
    yearsAsked(field.label) !== undefined
  ) {
    return 'years';
  }
  // A phone's country calling code is the profile's phone's, though it's a part of the phone
  // that the next rule rules out; its area code and extension aren't.
  if (PROFILE_KINDS.has(field.kind) && DIAL_CODE.test(asked)) return 'phone-code';
  // Only the profile is ruled out: "tell us about your previous experience" is still a question.
  if (PROFILE_KINDS.has(field.kind) && !NOT_THE_VALUE.test(asked)) {
    const group = field.group.trim().toLowerCase();
    // Another language's words count where the group shows it's about them.
    const elsewhere = isAboutThem(group, labels);
    const byWords = NOT_ASKING_FOR.test(asked)
      ? undefined
      : ((elsewhere ? nameAsked(asked, labels) : undefined) ??
        profileAsked(asked) ??
        (elsewhere && asksEmail(asked) ? 'email' : undefined) ??
        (elsewhere ? askedIn(DETAILS_ELSEWHERE, asked) : undefined));
    const profile = byWords ?? KIND_TOPICS[field.kind];
    // In a past job's group or a school's, a name, a town or a phone is that job's.
    const its = isEntryElsewhere(group, labels);
    if (profile !== undefined && !(its && AN_ENTRY_HAS.has(profile))) return profile;
  }
  return isOpen(field, asked) ? 'question' : 'unknown';
}
