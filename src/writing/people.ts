import type { Said } from '../bank/entry';
import type { Profile } from '../profiles/profile';

/*
 * Other people in their words, said by who they are (SPEC 4.14: "Other people's names become 'a
 * client' or 'my manager'"). Code finds a
 * name by what's around it, never by asking a model, and says it as their words say who the person
 * is ("my manager, Priya" is "my manager"), or as "someone" where they don't. Nothing else changes.
 */

/**
 * One word of a name: a capital, then small letters, with "’" after a first capital ("O’Neil") or
 * "-" between ("Sarah-Jane"). A possessive "’s" isn't part of it.
 */
const WORD = String.raw`\p{Lu}(?:['’]\p{Lu})?\p{Ll}+(?:-\p{Lu}?\p{Ll}+)*`;

/** A name of one to three words, on one line: "Priya", "Dana Lee", "Ana de Souza". */
const NAME = String.raw`(?<![\p{L}\p{N}'’-])${WORD}(?: (?:(?:de|da|van|von|bin|al) )?${WORD}){0,2}(?![\p{L}\p{N}])`;

/**
 * Words for who someone is to them: "manager", "client", "skipper", and family, as an answer on a
 * gap or on caring for someone names them ("my dad, Femi").
 */
export const ROLE_WORDS =
  'manager|boss|supervisor|lead|head|director|skipper|captain|mate|chef|editor|client|' +
  'customer|patient|student|pupil|colleague|co-worker|coworker|teammate|mentor|mentee|' +
  'intern|apprentice|trainee|report|starter|hire|engineer|designer|developer|analyst|nurse|' +
  'doctor|teacher|tutor|lecturer|professor|founder|owner|landlord|tenant|guest|passenger|' +
  'volunteer|coach|friend|neighbour|partner|recruiter|stakeholder|user|member|deckhand|' +
  'officer|CEO|CTO|carer|' +
  'mum|mom|mother|dad|father|parent|son|daughter|child|wife|husband|fiancée|fiancé|sister|' +
  'brother|sibling|aunt|uncle|cousin|niece|nephew|grandmother|grandfather|grandparent|grandma|' +
  'grandpa|grandad|granddad|gran|nan|mother-in-law|father-in-law|stepmum|stepmom|stepdad|' +
  'stepmother|stepfather|stepson|stepdaughter';

/** Who someone is to them, as their words can say it: "my manager", "our biggest client". */
const ROLE = String.raw`(?:[Mm]y|[Oo]ur|[Tt]he|[Aa]n?|[Oo]ne of (?:my|our|the)) (?:[a-z-]+ ){0,2}?(?:${ROLE_WORDS})(?![\p{L}-])`;

/** Someone, as their words say it before "called" or "named": "a quiet man called Femi". */
const PERSON = String.raw`(?:[Mm]y|[Oo]ur|[Tt]he|[Aa]n?) (?:[a-z-]+ ){0,2}?(?:${ROLE_WORDS}|man|woman|guy|lady|girl|boy|person|chap)(?![\p{L}-])`;

/** What comes before a name and says it's a person's: "Mrs", "Dr". */
const TITLE = String.raw`(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Professor|Sir|Dame|Chief|Alhaji|Alhaja|Pastor|Rev|Engr)\.? `;

/**
 * What only a person does, said of a name after it: "Tunde said", "Priya asked". Not "showed",
 * as results and figures show more often than people do, nor "led to", a cause.
 */
const DOES =
  'said|says|asked|asks|told|tells|thanked|agreed|suggested|explained|replied|emailed|rang|' +
  'messaged|texted|mentioned|noticed|decided|thought|felt|laughed|smiled|complained|' +
  'admitted|insisted|promised|volunteered|joined|quit|resigned|retired|hired|praised|' +
  'warned|reminded|recommended|reviewed|approved|wanted|knew|taught|trained|led(?! to)|' +
  'managed|refused|apologised|offered|took over|stepped in';

/**
 * What's done only to a person, said before a name: "asked Tunde", "covered for Priya". Not
 * "looked after" or "cared for", which a work answer says of a system as often ("I looked after
 * Salesforce"). A line of a resume starts with the last.
 */
const DONE_TO =
  'asked|told|thanked|emailed|rang|phoned|messaged|texted|hired|fired|promoted|mentored|' +
  'coached|reminded|warned|persuaded|convinced|interviewed|onboarded|covered for|' +
  'paired with|sat with|spoke to|spoke with|talked to|talked with|[Rr]eported to';

/** A job's title as a resume writes one: with a capital, and no "the". */
const JOB =
  'Manager|Supervisor|Director|Coordinator|Administrator|Lead|Engineer|Designer|Developer|' +
  'Architect|Analyst|Consultant|Specialist|Technician|Officer|Executive|President|Editor|Recruiter';

/** A name, with the title of their job where it comes first: "Store Manager Femi Bello". */
const JOB_AND_NAME = String.raw`(?:(?:${WORD} ){0,2}(?:${JOB}) )?${NAME}`;

/**
 * Where their words say who someone is: before the name ("my manager, Priya," or "(Priya)"). "On
 * the client" is where code runs too, and what does something there is no one: "On the client, React
 * caches it".
 */
const ROLE_BEFORE = new RegExp(
  String.raw`(?<!\b[Oo]n (?=the client, ${NAME} \p{Ll}))(${ROLE})(?:(,? )((?:${TITLE})?${NAME})(,(?= ))?| \(((?:${TITLE})?${NAME})\))`,
  'gu',
);

/** ... or by what they're called ("a quiet man called Femi"). */
const CALLED = new RegExp(String.raw`(${PERSON}),? (?:called|named) ((?:${TITLE})?${NAME})`, 'gu');

/** ... or after it ("Priya, my manager," or "Priya (my manager)"). */
const ROLE_AFTER = new RegExp(
  String.raw`((?:${TITLE})?${NAME})(?:, (${ROLE}),?| \((${ROLE})\))`,
  'gu',
);

/** What's followed by "at" and where somebody works: "the team at", "I was at", "nights at". */
const WORKS_THERE = `(?:${ROLE_WORDS}|team|crew|staff|[Ss]upport|[Ss]ales|nobody|everyone|worker|ward|office|shop|desk|shift|night|day|week|month|year|job|role)s?|was|were|is|am|are|be|been|work|worked|working|based|started|bounces`;

/** What's followed by "in" and what a thing is kept or made in: "it was in", "I built it in". */
const MADE_IT =
  'it|them|this|that|all|everything|be|is|was|were|been|built|made|wrote|written|kept|done|stored|saved|tracked';

/**
 * Words just before a name that say it's where they were or what they used: "the team at Harbour
 * Ferries", "at Kelp & Line", "it was in Excel", "using Knotwise". Only where they plainly do, as a
 * name sent by mistake is worse than a tool's left out: "I shouted at Tunde" and "I called in Priya"
 * are of people.
 */
const NOT_SOMEONE = new RegExp(
  String.raw`(?:(?:^|[.!?:\n]["”)]*)\s*(?:At|In)|\b(?:${WORKS_THERE}) at|\b(?:${MADE_IT}) in|\b[Uu]s(?:ing|ed)|\b(?:University|College|School|Bank|City|Port) of) (?:(?:\p{Lu}[\p{L}\p{N}’'-]* )+(?:&|or) )?$`,
  'u',
);

/** What follows who someone is, and goes on about them: "a client of ours", "a cook who left". */
const STILL_THEM = /^ (?:of|who|whose|that|from|at|in|on|with|and|but|to|for|as)\b/;

/** A name before what only a person does: "Tunde said", "Priya also asked". */
const DOING = new RegExp(
  String.raw`${NAME}(?= (?:also |then |later |just |finally )?(?:${DOES})\b)`,
  'gu',
);

/** How a plural or a thing is spelt at its end: "Results", "Passengers", "Automation". */
const THING = /(?:tion|sion|ment|ness|ism|ship|ies|[bcdfghklmnprtvwz]s)$/;

/**
 * Whether a word before what only a person does is a thing after all: at the start of a sentence,
 * where any word has a capital, one spelt as a plural or a thing ends, or one their words use
 * without a capital too ("Results showed", "Automation led", "Passengers complained").
 */
function likeAThing(found: string, text: string, at: number, lower: ReadonlySet<string>) {
  if (!startsSentence(text, at)) return false;
  const word = found.split(' ').at(-1) ?? '';
  return THING.test(word) || lower.has(word.toLowerCase());
}

/** A name with a title before it: "Mrs Bello", "Dr Okafor". */
const TITLED_NAME = new RegExp(String.raw`${TITLE}${NAME}`, 'gu');

/** Where something else says it's a person: what was done to them, "who", "and I". */
const SOMEONE = [
  new RegExp(String.raw`(?<=\b(?:${DONE_TO}) )${JOB_AND_NAME}`, 'gu'),
  new RegExp(String.raw`${NAME}(?=,? who\b)`, 'gu'),
  new RegExp(String.raw`${NAME}(?= and (?:I|me)\b)`, 'gu'),
  new RegExp(String.raw`(?<=\b(?:I|[Mm]e|[Uu]s) and )${NAME}`, 'gu'),
];

/**
 * Words with a capital that aren't anyone's name: the days and months, words a sentence starts
 * with, everyone and no one, and a team by what it does ("Finance asked").
 */
const NOT_NAMES = new Set(
  (
    'I January February March April May June July August September October November December ' +
    'Monday Tuesday Wednesday Thursday Friday Saturday Sunday ' +
    'Mondays Tuesdays Wednesdays Thursdays Fridays Saturdays Sundays The This That These Those It He ' +
    'She They We You My Our Their His Her Its Your Everyone Everybody Someone Somebody Nobody ' +
    'Anyone Each Both All Most Some Many Few One Another Every No Not Then When Where Why How ' +
    'What Who Which There Here Now Today Yesterday Tomorrow Last Next After Before Once If So But ' +
    'And Or Yet Because Although Though While Since Until Unless Later Soon First Finally Also ' +
    'Even Still Just Only Again Instead However Meanwhile Eventually Together In On At For With ' +
    'As During From To By Of Using Used Over Under Within Without About Across Around Between Through Like ' +
    'Despite Dear Thanks Yes Hi Well Mr Mrs Ms Miss Mx Dr Prof Professor Sir Dame Chief Alhaji ' +
    'Alhaja Pastor Rev Engr ' +
    'Management Leadership Finance Sales Marketing Support Legal Operations Engineering Product ' +
    'Design Security Compliance Procurement Customers Clients Users People Staff Team Board ' +
    'Matron Theatre Maintenance Reception Pharmacy Warehouse Kitchen Dispatch Payroll Accounts ' +
    'Mum Mom Dad Christmas Easter Ramadan Eid English British'
  ).split(' '),
);

/** A person in their words, by the name their words use, and how a request says them. */
export interface Person {
  name: string;
  /** The first time a text says them, unless it says who they are beside the name: "a client". */
  first: string;
  /** Every time after: "the client", "my manager", "someone". */
  as: string;
}

/** What a request says for someone their words and the person don't say who they are. */
const UNNAMED = ['someone', 'someone else', 'another person'];

const lowered = (role: string) => role.charAt(0).toLowerCase() + role.slice(1);

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const TITLED = new RegExp(String.raw`^${TITLE}`, 'u');

/** The title of their job before a name: "Store Manager " of "Store Manager Femi". */
const JOB_FIRST = new RegExp(String.raw`^(?:.* )?(?:${JOB}) (?=\S)`, 'u');

/** A job's title with no name after it: "reported to Operations Manager". */
const ONLY_A_TITLE = new RegExp(String.raw`(?:^| )(?:${JOB})$`, 'u');

/**
 * The name in words found as one, without a title or a word with a capital that isn't a name
 * before or after it: "Then Tunde" is "Tunde", "Mrs Bello" and "Store Manager Bello" are "Bello".
 * Empty where none is left.
 */
function nameIn(found: string): string {
  const words = found.replace(TITLED, '').replace(JOB_FIRST, '').split(' ');
  while (words.length > 0 && NOT_NAMES.has(words[0] ?? '')) words.shift();
  while (words.length > 0 && NOT_NAMES.has(words.at(-1) ?? '')) words.pop();
  return words.join(' ');
}

/**
 * Whether a name found at `at` in a text is something the profile names (`known`, whole names in
 * lower case), not a person: it is one, holds one ("Coastal Crossings Ltd"), or sits inside one
 * where the text names it. A word of one alone isn't: "Dayo asked" is someone, whatever "Dayo
 * Hart" is.
 */
function isKnown(name: string, known: readonly string[], text: string, at: number): boolean {
  return holds(name, known) || inside(text, at, name, known);
}

/** Whether a name is, or holds, one of `known`: "Coastal Crossings Ltd" holds "coastal crossings". */
const holds = (name: string, known: readonly string[]): boolean =>
  known.some((one) => ` ${name.toLowerCase()} `.includes(` ${one} `));

/** Whether words at `at` in a text sit inside where it names one of `known` ("Tola Foods"). */
function inside(text: string, at: number, words: string, known: readonly string[]): boolean {
  const said = text.toLowerCase();
  return known.some((one) => {
    for (let from = said.indexOf(one); from !== -1; from = said.indexOf(one, from + 1))
      if (from <= at && at + words.length <= from + one.length) return true;
    return false;
  });
}

/** Whole names, as `known` takes them: in lower case, none empty. */
const wholly = (known: readonly string[]) =>
  known.map((name) => name.toLowerCase().trim()).filter((name) => name !== '');

/**
 * The names a text gives, each as `peopleIn` would find it: "Coastal Crossings", "Kubernetes", and
 * a word with a capital at a sentence start ("Tell"), no one's name either.
 */
export const namesIn = (text: string): string[] =>
  [...text.matchAll(new RegExp(NAME, 'gu'))].map(([found]) => nameIn(found)).filter(Boolean);

/** A name, as its own word or words, with a title where one comes before it: "Mrs Bello". */
const mentionOf = (name: string) =>
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${TITLE})?${escaped(name)}(?![\p{L}\p{N}])`, 'u');

/** Whether one name is the other, or a word or run of words of it: "Tunde" of "Tunde Bakare". */
const partOf = (name: string, whole: string) => ` ${whole} `.includes(` ${name} `);

/**
 * The names the person keeps, or said are no one (`told`), for `saidByRole`'s `known`: a mention
 * that is one stays as it is, as "Ruby" the language does beside Ruby Okafor, a person.
 */
export const keptIn = (told: readonly Said[]): string[] =>
  told.flatMap(({ name, as }) => (as === null || as === name ? [name] : []));

/** "A regular customer" again is "the regular customer"; "my manager" stays "my manager". */
const again = (role: string) =>
  (role.charAt(0).toLowerCase() + role.slice(1)).replace(/^(?:an?|one of (?:my|our|the)) /, 'the ');

/**
 * The people named in their words, each once, with how a request says them: as the person said
 * (`told`, from the story card), else by who any of the words says they are, else "someone", then
 * "someone else", then "another person". A name they keep, or said is no one, isn't a person here.
 * `known` holds what's named that isn't a person: what the profile names and the story's place.
 */
export function peopleIn(
  texts: readonly string[],
  known: readonly string[] = [],
  told: readonly Said[] = [],
): Person[] {
  const names = wholly(known);
  const kept = told.flatMap(({ name, as }) => (as === name ? [name] : []));
  const noOne = told.flatMap(({ name, as }) => (as === null ? [name] : []));
  const roles = new Map(
    told.flatMap(({ name, as }) =>
      as === null || as === name || UNNAMED.includes(as) ? [] : [[name, as] as const],
    ),
  );
  const found: string[] = [];
  /** Someone a role or a title says is a person: never taken for what the profile names. */
  const sure = (words: string, role?: string) => {
    const name = nameIn(words);
    if (name === '' || ONLY_A_TITLE.test(name)) return;
    // A name they keep is theirs to send in any form: "Tunde" and "Tunde Bakare" are one person.
    if (kept.some((one) => partOf(one, name) || partOf(name, one))) return;
    // A name they said is no one is only that: "Ruby" the language, never Ruby Okafor.
    if (noOne.some((one) => partOf(name, one))) return;
    if (!found.includes(name)) found.push(name);
    if (role !== undefined && !roles.has(name)) roles.set(name, role);
  };
  /** Someone only what they did says is a person, unless it's what the profile names. */
  const maybe = (words: string, text: string, at: number) => {
    const name = nameIn(words);
    const from = at + words.indexOf(name);
    if (name === '' || isKnown(name, names, text, from)) return;
    if (!NOT_SOMEONE.test(text.slice(0, from))) sure(name);
  };
  // The words their texts use without a capital: never a name where one starts a sentence.
  const lower = new Set(
    texts.flatMap((text) => text.match(/(?<![\p{L}'’-])\p{Ll}[\p{L}'’-]*/gu) ?? []),
  );
  for (const text of texts) {
    for (const [, role = '', , name, , within] of text.matchAll(ROLE_BEFORE))
      sure(name ?? within ?? '', role);
    for (const [, role = '', name = ''] of text.matchAll(CALLED)) sure(name, role);
    // A name the profile names before a role is the place, not the person: in "At Tola Foods, my
    // manager, Tola, showed me round", the manager is Tola.
    // So is one that's plainly where it was, where who comes after it goes on to do something: "At
    // Kelpline, a customer gets an email".
    for (const { 0: all, 1: found = '', 2: after = '', 3: within, index } of text.matchAll(
      ROLE_AFTER,
    )) {
      const name = nameIn(found);
      const rest = text.slice(index + all.length);
      const isWhere =
        /^(?:[Aa]n?|[Tt]he) /.test(after) &&
        !all.endsWith(',') &&
        /^(?: \p{Ll}|[’']s )/u.test(rest) &&
        !STILL_THEM.test(rest) &&
        NOT_SOMEONE.test(text.slice(0, index + found.indexOf(name)));
      if (!holds(name, names) && !isWhere) sure(found, within ?? after);
    }
    for (const [name] of text.matchAll(TITLED_NAME)) sure(name);
    for (const doing of text.matchAll(DOING))
      if (!likeAThing(doing[0], text, doing.index, lower)) maybe(doing[0], text, doing.index);
    for (const cue of SOMEONE)
      for (const found of text.matchAll(cue)) maybe(found[0], text, found.index);
  }
  // Someone the person said who they are is someone wherever they're named, cue or none.
  for (const { name } of told) if (texts.some((text) => mentionOf(name).test(text))) sure(name);
  // One person named two ways is one: "Tunde" or "Mr Bakare" is Tunde Bakare where their words
  // name him whole too, and gives him a role it had where he has none.
  for (const name of [...found]) {
    const into = found.find((other) => other !== name && partOf(name, other));
    if (into === undefined) continue;
    const role = roles.get(name);
    if (role !== undefined && !roles.has(into)) roles.set(into, role);
    found.splice(found.indexOf(name), 1);
  }
  // In the order they first come in their words, by any word of their name, for who's "someone"
  // and who's "someone else".
  const at = (words: string) => {
    const text = texts.findIndex((one) => one.includes(words));
    return text === -1 ? Infinity : text * 100_000 + (texts[text]?.indexOf(words) ?? 0);
  };
  const first = (name: string) => Math.min(...[name, ...name.split(' ')].map(at));
  found.sort((one, other) => first(one) - first(other));
  /** A role the person gave someone named more fully, or more briefly, than here. */
  const toldRole = (name: string) =>
    told.find(
      ({ name: one, as }) =>
        as !== null &&
        as !== one &&
        !UNNAMED.includes(as) &&
        one !== name &&
        (partOf(name, one) || partOf(one, name)),
    )?.as ?? undefined;
  let next = 0;
  return found.map((name) => {
    const role = roles.get(name) ?? toldRole(name);
    if (role !== undefined) return { name, first: lowered(role), as: again(role) };
    const as = UNNAMED[Math.min(next, UNNAMED.length - 1)] ?? 'someone';
    next += 1;
    return { name, first: as, as };
  });
}

/** Whether a word starts a sentence, so what's said in its place starts with a capital. */
const startsSentence = (text: string, at: number) =>
  /(?:^\s*(?:[-*•]\s+)?|[.!?]["'’”)]*\s+|\n\s*(?:[-*•]\s+)?)$/.test(text.slice(0, at));

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/**
 * Their words with each person said as `peopleIn` found them, in one pass in order: "My manager,
 * Priya, asked" is "My manager asked", "Priya, my manager, asked" is "My manager asked", and every
 * other mention of Priya, or of her name alone where a title or a surname came with it, is "my
 * manager". Someone told as "a colleague" is that the first time and "the colleague" after.
 * `known` is what's named that isn't a person, as `peopleIn` had it: a name inside one stays.
 */
export function saidByRole(
  text: string,
  people: readonly Person[],
  known: readonly string[] = [],
): string {
  if (people.length === 0) return text;
  const names = wholly(known);
  const byName = new Map(people.map((person) => [person.name, person]));
  const seen = new Set<string>();
  /** Whether a name found beside a role is one of them, by their whole name or a part of it. */
  const beside = (found: string) => {
    const name = nameIn(found);
    const person = name === '' ? undefined : people.find((one) => partOf(name, one.name));
    if (person !== undefined) seen.add(person.name);
    return person !== undefined;
  };
  // Who they are, where it's said beside the name, is all that stays of the two.
  const said = text
    .replace(
      ROLE_BEFORE,
      (
        whole,
        role: string,
        _comma,
        name: string | undefined,
        _after,
        within: string | undefined,
      ) => (beside(name ?? within ?? '') ? role : whole),
    )
    .replace(CALLED, (whole, role: string, name: string) => (beside(name) ? role : whole))
    .replace(
      ROLE_AFTER,
      (
        whole,
        name: string,
        after: string | undefined,
        within: string | undefined,
        at: number,
        all: string,
      ) => {
        const role = after ?? within;
        if (role === undefined || !beside(name)) return whole;
        return startsSentence(all, at) ? capital(role) : role;
      },
    );
  // Then each mention, with any title: the whole name, or a word of it alone, longest first.
  const owner = new Map<string, string>();
  for (const { name } of people)
    for (const mention of [name, ...name.split(' ').filter((word) => /^\p{Lu}/u.test(word))])
      if (!owner.has(mention)) owner.set(mention, name);
  const mentions = [...owner.keys()].sort((one, other) => other.length - one.length);
  const each = new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:${TITLE})?(${mentions.map(escaped).join('|')})(?![\p{L}\p{N}])`,
    'gu',
  );
  return said.replace(each, (whole: string, mention: string, at: number, all: string) => {
    const person = byName.get(owner.get(mention) ?? '');
    // Never inside what the profile names: "Tola" in "Tola Foods" is the company's.
    if (person === undefined || inside(all, at, whole, names)) return whole;
    const words = seen.has(person.name) ? person.as : person.first;
    seen.add(person.name);
    return startsSentence(all, at) ? capital(words) : words;
  });
}

/**
 * What a profile names that isn't a person, for `peopleIn`'s `known`: its companies, schools,
 * projects and certifications, so "Harbour Ferries asked me" stays. Not its skills: a colleague
 * called Ruby saying something is likelier in a story than the language doing it.
 */
export const namedOn = (profile: Profile | undefined): string[] =>
  profile === undefined
    ? []
    : [
        ...profile.experience.map(({ company }) => company),
        ...profile.education.map(({ institution }) => institution),
        ...profile.projects.map(({ name }) => name),
        ...profile.certifications.flatMap(({ name, issuer }) => [name, issuer]),
      ].filter((name) => name !== '');

/** Words before a name that make it a place: "in Portsmouth", "at the port in Lagos". */
const PLACE = /\b(?:in|at|near|across|around|outside|inside|throughout|via|into|onto)\s+$/i;

/** The title of their job just before a name: "Store Manager " of "with Store Manager Femi". */
const JOB_BEFORE = new RegExp(String.raw`(?:${WORD} ){0,2}(?:${JOB}) $`, 'u');

/** A word with a capital just before a name, as a product's has: "GitHub Actions", "AWS Lambda". */
const PART_OF = /(?:^|\s)(?!I\s)\p{Lu}[\p{L}\p{N}]*\s+$/u;

/** Someone the story card asks about, by name, and as their words wrote it: "Mrs Bello". */
export interface Unplaced {
  name: string;
  shown: string;
  /** Whether their words say it's someone ("Tunde said"), so "Not a person" isn't offered. */
  sure: boolean;
}

/**
 * The people in a story whose words don't say who they are, to ask the person (SPEC 4.14,
 * "unless the person says otherwise"), each once by their whole name, in the order they come:
 * those said as "someone", and a name mid-sentence with nothing around it ("I redrew it with
 * Tunde"), never one after "in" or "at", a place, nor the end of a longer name ("GitHub Actions"),
 * nor what the profile names, nor a job's title alone. None the person has answered, by their name or a part of it.
 * `texts` are what a request sends of the story, as `peopleIn`'s are: its words, and its facts.
 */
export function unplaced(
  texts: readonly string[],
  known: readonly string[] = [],
  told: readonly Said[] = [],
): Unplaced[] {
  const people = peopleIn(texts, known, told);
  const names = wholly(known);
  /** Whether they answered for this name: one they said is no one, only as it is or a part. */
  const answered = (name: string) =>
    told.some((one) => partOf(name, one.name) || (one.as !== null && partOf(one.name, name)));
  const asked: Unplaced[] = [];
  /** Asks about someone once, by the longer of two names for them. */
  const ask = (name: string, shown: string, sure: boolean) => {
    const same = asked.find((one) => partOf(one.name, name) || partOf(name, one.name));
    if (same === undefined) asked.push({ name, shown, sure });
    else {
      if (name.length > same.name.length) Object.assign(same, { name, shown });
      same.sure ||= sure;
    }
  };
  const found = texts.flatMap((words) =>
    [...words.matchAll(new RegExp(String.raw`(?:${TITLE})?${JOB_AND_NAME}`, 'gu'))].map(
      (match) => [words, match] as const,
    ),
  );
  for (const [words, match] of found) {
    const name = nameIn(match[0]);
    if (name === '' || ONLY_A_TITLE.test(name) || answered(name)) continue;
    const title = TITLED.exec(match[0])?.[0] ?? '';
    const person = people.find((one) => partOf(name, one.name));
    if (person !== undefined) {
      const shown = name === person.name ? `${title}${name}` : person.name;
      if (UNNAMED.includes(person.as)) ask(person.name, shown, true);
      continue;
    }
    const at = match.index + match[0].indexOf(name);
    const before = words.slice(0, at).replace(JOB_BEFORE, '');
    if (isKnown(name, names, words, at)) continue;
    if (startsSentence(words, at) || PLACE.test(before) || PART_OF.test(before)) continue;
    ask(name, name, false);
  }
  return asked;
}
