import type { ProfileInput } from '../profiles/profile';
import { BULLET, COUNTRIES, EMAIL, JOB_WORD, LINK, ROLE_ENDINGS } from './patterns';
import { blocksOf, colonBlocksOf, headsBlock } from './blocks';
import { certificationsOf, projectOf } from './projects';
import { degreeAndSchool, degreeOf, titleAndCompany } from './roles';
import type { ResumeLine } from './text';

/** What the resume says, as a profile takes it, minus the profile's own name. */
export type ResumeProfile = Omit<ProfileInput, 'name'>;

/** A part of the profile code read but isn't sure of, and why, for "check your profile". */
export interface Unsure {
  /**
   * Where it is: `contact.fullName`, or a part of a role or degree named by its id,
   * `experience.experience-1.dates`, so it stays with that entry when others are removed or moved.
   */
  field: string;
  /** In a few words, for the person: "the dates were unclear". */
  reason: string;
}

export interface ParsedResume {
  profile: ResumeProfile;
  unsure: Unsure[];
}

export type SectionKind =
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'languages'
  | 'contact'
  /** A section a profile has no place for ("Volunteer Work", "Awards"): its lines are left out. */
  | 'other';

/** How resumes name their sections, in English. */
const SECTION_NAMES: Readonly<Record<SectionKind, RegExp>> = {
  summary: /^(summary|profile|about( me)?|(professional|career) summary|objective)$/i,
  experience:
    /^(((work|professional|relevant|employment) )?(experience|history)|employment|work)$/i,
  education: /^(education|academic background|qualifications)$/i,
  skills: /^(((technical|core|key) )?skills( (and|&) tools)?|tools|technologies|expertise)$/i,
  projects: /^((selected |personal |side )?projects)$/i,
  certifications:
    /^(certifications?|certificates?|licen[cs]es( (and|&) certifications)?|courses)$/i,
  languages: /^languages?$/i,
  contact: /^(contact( details)?|details|personal details)$/i,
  other:
    /^(volunteer(ing)?( work| experience)?|awards?( (and|&) honou?rs)?|honou?rs( (and|&) awards)?|achievements?|interests|hobbies|publications?|writing( (and|&) open source)?|open source( contributions)?|references?|activities|extracurricular( activities)?|leadership|affiliations|memberships?)$/i,
};

/** Sections that hold roles, degrees and the like, whose headings never name the person. */
const ROLE_SECTIONS: ReadonlySet<SectionKind> = new Set([
  'experience',
  'education',
  'projects',
  'certifications',
]);

/** The same names with the spaces between their words left out: "workexperience". */
const RUN_TOGETHER = Object.fromEntries(
  Object.entries(SECTION_NAMES).map(([kind, name]) => [
    kind,
    new RegExp(name.source.replaceAll(' ', ''), name.flags),
  ]),
) as Readonly<Record<SectionKind, RegExp>>;

/**
 * Whether a line is set in wide letter spacing, as PDFs read it: letters apart, "W O R K  E X P E R I
 * E N C E", with a kerned pair left together here and there ("S U M M A RY"), and perhaps an "&"
 * joining two ("S K I L L S & E X P E R T I S E"). The spaces between its words are lost among the
 * rest.
 */
function spacedOut(line: string): boolean {
  const pieces = line.split(/ +/).filter((piece) => piece !== '&');
  return (
    pieces.length >= 4 &&
    pieces.every((piece) => /^\p{L}{1,2}$/u.test(piece)) &&
    pieces.filter((piece) => piece.length === 1).length * 2 >= pieces.length
  );
}

/**
 * The section a line names, if it's a section heading. A short heading that joins two ("Education &
 * Qualifications", "Skills and Interests") is the section its first part names, but not a role
 * such as "Education and Outreach Coordinator", nor a line with more on it than a heading has: a
 * tab, a comma, a dot between parts or a digit, as a role's dates, company or place bring.
 */
export function sectionOf(line: string): SectionKind | undefined {
  const name = line.trim().replace(/:$/, '');
  const kinds = Object.keys(SECTION_NAMES) as SectionKind[];
  if (spacedOut(name)) {
    const letters = name.replaceAll(' ', '');
    // One that joins two with "&" is the section its first part names, as a heading set the usual
    // way is.
    const [first = ''] = letters.split('&');
    return (
      kinds.find((kind) => RUN_TOGETHER[kind].test(letters)) ??
      kinds.find((kind) => RUN_TOGETHER[kind].test(first))
    );
  }
  const kind = kinds.find((each) => SECTION_NAMES[each].test(name));
  if (kind !== undefined) return kind;
  if (/[\t,·|•●\d]/.test(name)) return undefined;
  const [first, second] = name.split(/\s+(?:&|and)\s+/i);
  const short = name.split(/\s+/).length <= 5;
  return first !== undefined && second !== undefined && short && !ROLE_ENDINGS.test(second)
    ? kinds.find((each) => SECTION_NAMES[each].test(first))
    : undefined;
}

const SEPARATORS = /\s*(?:·|\||[•●]|\t)\s*/;

/**
 * A phone number: at least 8 digits, with the spaces, dashes and brackets numbers are written in,
 * from its opening bracket ("(+234)800…", "(555) 010-0200"), unless that bracket is never closed.
 */
function phoneIn(text: string): string | undefined {
  for (const match of text.matchAll(/\(?\+?\d[\d ()-]{6,}\d/g)) {
    const found = match[0].trim();
    const phone = found.startsWith('(') && !found.includes(')') ? found.slice(1) : found;
    const yearRange = /^\d{4}\s*-\s*\d{4}$/.test(phone);
    if (phone.replace(/\D/g, '').length >= 8 && !yearRange) return phone;
  }
  return undefined;
}

/** The site an address is on, without its scheme or "www.": "linkedin.com". */
const siteOf = (url: string) =>
  url
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/^www\./i, '')
    .split(/[/?#]/)[0]
    ?.toLowerCase() ?? '';

/** Words a header sets as links, which are never its headline: "Email", "LinkedIn". */
const LINK_LABEL =
  /^(e-?mail|mail|linkedin|github|gitlab|portfolio|website|web|site|blog|twitter|x|behance|dribbble|medium|stack overflow|resume|cv)$/i;

/** What a link's address says it is: a LinkedIn or GitHub page, a portfolio, or a website. */
export function linkKind(url: string): 'linkedin' | 'github' | 'portfolio' | 'website' {
  if (/linkedin\.com\//i.test(url)) return 'linkedin';
  if (/github\.com\//i.test(url)) return 'github';
  if (/(behance|dribbble)\.net|portfolio/i.test(url)) return 'portfolio';
  return 'website';
}

/**
 * A cell's items ("Figma, prototyping · user research"). A comma inside brackets stays in its item
 * ("Ableton (warping, sidechain)"), but a cell whose brackets don't close on it splits at every
 * comma; and a cell that is all in brackets is a list of its own: "(Sculpting, Rigging)".
 */
function cellItems(cell: string): string[] {
  const whole = /^\((.*)\)$/.exec(cell.trim());
  const text = whole && !/[()]/.test(whole[1] ?? '') ? (whole[1] ?? '') : cell;
  const items: string[] = [];
  let item = '';
  let depth = 0;
  for (const char of text) {
    if (char === '(') depth++;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,·|•●;]/.test(char)) {
      items.push(item);
      item = '';
    } else {
      item += char;
    }
  }
  items.push(item);
  return depth === 0 ? items : text.split(/[,·|•●;]/);
}

/**
 * An item less the full stop that closes its list: "Toon Boom, TVPaint." ends at "TVPaint". Letters
 * with a full stop after each keep theirs ("S.E.O."), as an ellipsis does.
 */
const withoutStop = (item: string) =>
  /[^.]\.$/.test(item) && !/(?:^|\s)(?:\p{L}\.){2,}$/u.test(item) ? item.slice(0, -1) : item;

/**
 * Splits a list line ("Figma, prototyping · user research") into its items, a column gap too. The
 * "and" before a list's last item isn't part of it ("Figma, Sketch, and Rhino").
 */
const itemsOf = (line: string) =>
  line
    .split('\t')
    .flatMap(cellItems)
    .map((item) =>
      withoutStop(
        item
          .trim()
          .replace(BULLET, '')
          .replace(/^(?:and|&)\s+/i, ''),
      ),
    )
    .filter((item) => item.length > 0 && item.length <= 100);

/** How many more brackets a text opens than it closes: 1 for "Modelling (Revit,", -1 for "Rhino)". */
const brackets = (text: string) =>
  (text.match(/\(/g)?.length ?? 0) - (text.match(/\)/g)?.length ?? 0);

/** The small words a phrase is joined with, which a list's line rarely ends on or starts with. */
const JOINING = /^(?:and|or|of|to|in|for|with|&)$/i;

/**
 * A list's lines with an item that wraps onto the next line joined again: "…, Concept and" over
 * "massing studies", or "…, design" over "for small budgets". Only where the break falls inside a
 * phrase, on a joining word, with no separator or closing full stop before it, so one skill a
 * line in lowercase ("sketching" over "model making") stays apart, as does a list that ends. And
 * a skill's brackets that close on the next line, into the cell that opened them.
 */
function joinedWraps(texts: readonly string[]): string[] {
  const joined: string[] = [];
  for (const text of texts) {
    const before = joined.at(-1)?.trim();
    const next = text.trim();
    // A bracket that closes on the next line, into the cell that opened it, as a skills table read
    // row by row wraps one: "Modelling (Revit, Rhino,⇥Sketching" over "SketchUp)" is Modelling with
    // its three, then Sketching.
    const cells = before?.split('\t') ?? [];
    const open = cells.findIndex((cell) => brackets(cell) > 0);
    if (open !== -1 && !next.includes('\t') && brackets(next) < 0) {
      cells[open] = `${cells[open] ?? ''} ${next}`;
      joined[joined.length - 1] = cells.join('\t');
      continue;
    }
    const wraps =
      before !== undefined &&
      !/[,;:|·•●.]$/.test(before) &&
      /^\p{Ll}/u.test(next) &&
      (JOINING.test(before.split(/\s+/).at(-1) ?? '') || JOINING.test(next.split(/\s+/)[0] ?? ''));
    if (wraps) joined[joined.length - 1] = `${before} ${next}`;
    else joined.push(text);
  }
  return joined;
}

/**
 * A group's label: a few words of letters, as "Tools", "UI/UX", "Hand-Drawn Animation" and
 * "Photogrammetry and Retopology Tools" are.
 */
const LABEL = /^[\p{L}&/-]+(?: [\p{L}&/-]+){0,4}$/u;

/**
 * A language's level written on its own: a CEFR level ("C2"), a word ("Native", "Fluent"), or one
 * of LinkedIn's ("Limited working proficiency").
 */
const LEVEL =
  /^(?:[abc][12]\+?|native(?: speaker)?|mother tongue|bilingual|fluent|proficient|advanced|(?:upper[- ])?intermediate|elementary|basic|beginner|conversational|(?:elementary|limited working|professional working|full professional|native or bilingual) proficiency)$/i;

/** The small words sentences are made of, which a list of skills rarely has. */
const PROSE_WORDS = new Set(
  'the a an of to i my me we our with for in on and or that which who is are was were have has by at from as'.split(
    ' ',
  ),
);

/**
 * Prose among skills: an item, between commas, of more than six words, two or more of them the
 * small words of sentences. A list's items are short, so "Design of Experiments" and "Git and
 * GitHub" aren't prose, while a sentence runs on with no comma for long.
 */
function isProse(text: string): boolean {
  return text.split(',').some((item) => {
    const words = item
      .split(/\s+/)
      .map((word) => word.toLowerCase().replace(/[^\p{L}]/gu, ''))
      .filter((word) => word !== '');
    return words.length > 6 && words.filter((word) => PROSE_WORDS.has(word)).length >= 2;
  });
}

/** A line's clauses, split at its semicolons outside brackets. */
function clausesOf(line: string): string[] {
  const clauses: string[] = [];
  let clause = '';
  let depth = 0;
  for (const char of line) {
    if (char === '(') depth++;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ';' && depth === 0) {
      clauses.push(clause);
      clause = '';
    } else {
      clause += char;
    }
  }
  clauses.push(clause);
  return clauses;
}

/**
 * A skills section's lines less their prose: a sentence run on after a list, past a semicolon
 * outside brackets ("Ableton, Reaper; I map how nurses work…"), or a paragraph. A sentence that
 * runs on over a line break is prose on both lines: a line that doesn't end its sentence before a
 * line of prose that starts in lowercase, and a line in lowercase after a line of prose.
 */
function withoutProse(lines: readonly string[]): string[] {
  const texts = lines.map((line) => line.trim());
  const clauses = texts.map(clausesOf);
  const prose = clauses.map((parts) => parts.map(isProse));
  const runsOn = texts.map((text) => !/[.!?]$/.test(text));
  const lower = texts.map((text) => /^\p{Ll}/u.test(text));
  const lastProse = (at: number) => prose[at]?.at(-1) === true;
  for (let at = 1; at < texts.length; at++) {
    if (lastProse(at - 1) && runsOn[at - 1] === true && lower[at] === true) {
      prose[at] = (clauses[at] ?? []).map(() => true);
    }
  }
  for (let at = texts.length - 2; at >= 0; at--) {
    const parts = prose[at];
    if (parts && runsOn[at] === true && lower[at + 1] === true && prose[at + 1]?.[0] === true) {
      parts[parts.length - 1] = true;
    }
  }
  return clauses.flatMap((parts, at) => {
    const list = parts.filter((_, index) => prose[at]?.[index] !== true);
    return list.length > 0 ? [list.join(';')] : [];
  });
}

/**
 * A skills line without the label of its group: "Tools: Figma, Sketch", or a label in a column of
 * its own, "Languages⇥Python, Go", told from two skills side by side ("Python⇥Django") by the list
 * after it.
 */
function withoutLabel(line: string): string {
  // Runs of spaces close up, but a column gap is never inside a label.
  const isLabel = (text: string) => LABEL.test(text.trim().replace(/ {2,}/g, ' '));
  const colon = line.indexOf(':');
  if (colon > 0 && isLabel(line.slice(0, colon))) return line.slice(colon + 1).trim();
  const [label = '', ...rest] = line.split('\t');
  const list = rest.join('\t');
  return isLabel(label) && cellItems(list).length > 1 ? list : line;
}

/** Names that are a country and also a state elsewhere: "Atlanta, Georgia" or "Tbilisi, Georgia". */
const COUNTRY_OR_STATE: ReadonlySet<string> = new Set(['georgia']);

interface Place {
  city: string;
  region: string;
  country: string;
}

/**
 * Where someone lives, written "City, Region", "City, Country" or "City, Region, Country". Outside a
 * contact section, the last part must be a country or a short code ("OR", "NSW"), so a role and its
 * company ("Product Designer, Parcel") are never a place, even beside an email address.
 */
function placeIn(part: string, inContactSection: boolean): Place | undefined {
  const pieces = part.split(',').map((piece) => piece.trim());
  const word = /^\p{L}[\p{L} .'’-]*$/u;
  if (pieces.length < 2 || pieces.length > 3 || !pieces.every((piece) => word.test(piece))) {
    return undefined;
  }
  const last = pieces.at(-1) ?? '';
  const isCountry = COUNTRIES.has(last.toLowerCase());
  if (!inContactSection && !isCountry && !/^[A-Z]{2,3}$/.test(last)) return undefined;
  const [city = '', middle = ''] = pieces;
  if (pieces.length === 3) return { city, region: middle, country: last };
  return isCountry && !COUNTRY_OR_STATE.has(last.toLowerCase())
    ? { city, region: '', country: last }
    : { city, region: last, country: '' };
}

/**
 * The label some resumes give where they live: "LOCATION: Kumasi, Ghana", "Address: …". Only these
 * come off, so another label's list ("Languages: English, Twi") is never read as a place.
 */
const PLACE_LABEL =
  /^(?:(?:current|home)\s+)?(?:location|address|city|residence|based in|lives in)\s*:\s*/i;

/** What some resumes put above the name. */
const DOCUMENT_TITLE = /^(curriculum vitae|resume|résumé|cv)$/i;

/** A name as resumes set it: two to five words of letters, with no digits or @. */
const looksLikeName = (text: string) =>
  /^\p{L}[\p{L}'’.-]*(\s+\p{L}[\p{L}'’.-]*){1,4}$/u.test(text.trim());

/**
 * A name and a job title on one line, a comma between ("Ada Okafor, Product Designer"), as two;
 * nothing when the line isn't that, such as a place ("Port Harcourt, Nigeria") or a role and its
 * company ("Product Designer, Kumo").
 */
function nameAndTitle(text: string): [string, string] | undefined {
  const comma = text.indexOf(',');
  if (comma < 0) return undefined;
  const name = text.slice(0, comma).trim();
  const title = text.slice(comma + 1).trim();
  return looksLikeName(name) && !ROLE_ENDINGS.test(name) && ROLE_ENDINGS.test(title)
    ? [name, title]
    : undefined;
}

/** Symbols set around a part of the header for show, as code-styled templates do: "<Ada", "/>". */
const DECORATION = /^[<>{}[\]/\\|_*~#=]+|[<>{}[\]/\\|_*~#=]+$/g;

interface HeaderPart {
  text: string;
  setApart: boolean;
  runTogether: boolean;
}

/** A set-apart part that is one word and no job word: half of a name set over two lines. */
const nameWord = (part: HeaderPart | undefined): part is HeaderPart =>
  part !== undefined &&
  part.setApart &&
  !part.runTogether &&
  /^\p{L}[\p{L}'’.-]*$/u.test(part.text) &&
  !ROLE_ENDINGS.test(part.text);

/**
 * The header's parts, line by line, with a name set a word to a line ("ADA" over "OKAFOR") as one
 * part: set-apart lines in a row that are each a word and no job word.
 */
function headerPartsOf(lines: readonly (readonly HeaderPart[])[]): HeaderPart[] {
  const parts: HeaderPart[] = [];
  for (let index = 0; index < lines.length; index++) {
    const words: string[] = [];
    let next = index;
    for (let line = lines[next]; line?.length === 1 && nameWord(line[0]); line = lines[++next]) {
      words.push(line[0].text);
    }
    if (words.length >= 2) {
      parts.push({ text: words.join(' '), setApart: true, runTogether: false });
      index = next - 1;
    } else {
      parts.push(...(lines[index] ?? []));
    }
  }
  return parts;
}

/** "ADA OKAFOR" as "Ada Okafor"; resumes often set the name in capitals. */
const fromCapitals = (name: string) =>
  name.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, before: string, letter: string) => {
    return before + letter.toUpperCase();
  });

/**
 * The names of the languages people speak, in English: the browser's own list ("yoruba"), and the
 * names resumes often give that it lists under another ("Mandarin" for Chinese, "Farsi" for Persian).
 */
const SPOKEN: ReadonlySet<string> = (() => {
  const names = new Set(['mandarin', 'cantonese', 'hokkien', 'farsi', 'tagalog', 'pidgin']);
  const display = new Intl.DisplayNames(['en'], { type: 'language' });
  for (let first = 97; first <= 122; first++) {
    for (let second = 97; second <= 122; second++) {
      const code = String.fromCharCode(first, second);
      const name = display.of(code);
      if (name !== undefined && name !== code) names.add(name.toLowerCase());
    }
  }
  return names;
})();

/** Whether text names a language people speak: "Mandarin (native), English", not "Python, Go". */
const namesSpoken = (text: string) =>
  text.split(/[^\p{L}]+/u).some((word) => SPOKEN.has(word.toLowerCase()));

/** A cell that is a section's heading set in capitals, as headings in a column of their own are. */
function headingCell(cell: string): SectionKind | undefined {
  const capitals = cell === cell.toUpperCase() && cell !== cell.toLowerCase();
  return capitals ? sectionOf(cell) : undefined;
}

/**
 * A heading set in a column of its own, on the line of its section's first line ("SKILLS⇥Figma,
 * Sketch"): the section, and the line without it. Only a heading in capitals, so a role's own
 * "Tools⇥Figma, Jira" never ends the section it's in; never one with another such heading beside
 * it, which is two columns read straight across; "LANGUAGES" only beside a language people
 * speak, since a skills table's own group label ("LANGUAGES⇥Python, Go") isn't one; and never a
 * section a profile has no place for, which is such a label too ("LEADERSHIP⇥Mentoring, hiring").
 */
function besideHeading(line: ResumeLine): { kind: SectionKind; rest: ResumeLine } | undefined {
  const [cell = '', ...others] = line.text.split('\t');
  const rest = others.join('\t').trim();
  const kind = headingCell(cell.trim());
  if (
    kind === undefined ||
    kind === 'other' ||
    rest === '' ||
    headingCell((others[0] ?? '').trim()) !== undefined
  ) {
    return undefined;
  }
  if (kind === 'languages' && !namesSpoken(rest)) return undefined;
  // The heading's size made the line a heading; what's beside it is the section's own text.
  return { kind, rest: { ...line, text: rest, heading: false } };
}

/**
 * A name set in wide letter spacing ("A D A  O K A F O R"), whose PDF loses the gap between its words
 * among the rest: its letters, broken where a hint's words run together into exactly those letters
 * (the file's name, "Ada_Okafor_Resume.pdf", or an address, "ada.okafor@…"), or else run together.
 */
function spacedName(text: string, hints: readonly string[]): { text: string; broken: boolean } {
  const letters = text.replaceAll(' ', '');
  const lower = letters.toLowerCase();
  for (const hint of hints) {
    const words = hint.toLowerCase().split(/[^\p{L}]+/u);
    for (let start = 0; start < words.length; start++) {
      let joined = '';
      for (let end = start; end < words.length && joined.length < lower.length; end++) {
        joined += words[end] ?? '';
        if (end === start || joined !== lower) continue;
        // The letters as the resume set them, broken where the hint's words are.
        let at = 0;
        const broken = words.slice(start, end + 1).map((word) => {
          at += word.length;
          return letters.slice(at - word.length, at);
        });
        return { text: broken.join(' '), broken: true };
      }
    }
  }
  return { text: letters, broken: false };
}

/**
 * How a line on its own is set, to tell a heading from a role's own label: marked as a heading, or
 * else whether it's in bold, in capitals, and ends in a colon ("Achievements:").
 */
function lookOf({ text, heading, bold }: ResumeLine): string {
  if (heading) return 'heading';
  const letters = text.replace(/[^\p{L}]/gu, '');
  const capitals = letters !== '' && letters === letters.toUpperCase();
  return [bold, capitals, text.trimEnd().endsWith(':')].join(' ');
}

/** Groups lines under the section headings they follow; lines before the first are the header. */
export function sectionsOf(lines: readonly ResumeLine[]): {
  header: ResumeLine[];
  sections: { kind: SectionKind; lines: ResumeLine[] }[];
} {
  const header: ResumeLine[] = [];
  const sections: { kind: SectionKind; lines: ResumeLine[] }[] = [];
  // How this resume sets its headings, as its first one does: a resume whose headings stand on
  // their own lines has no heading beside its text, so its roles' "TOOLS⇥Figma" are only labels.
  let besideText: boolean | undefined;
  // And how that first heading looks: a section a profile has no place for opens only on a line
  // set the same way, so a role's own "Achievements:" or "Leadership" stays in the role. Before
  // any heading, it opens only on a line marked as one. A section it has a place for opens
  // however it's set, since headings aren't always set alike and PDFs never say bold, but for a
  // role's own plain "Projects": in an experience section, right under a
  // line that can head a role rather than under a bullet, and not set as the first heading was.
  let look: string | undefined;
  let previous: ResumeLine | undefined;
  for (const line of lines) {
    const named = sectionOf(line.text);
    const setLike = look === undefined ? line.heading : lookOf(line) === look;
    const roleLabel =
      named === 'projects' &&
      look !== undefined &&
      !setLike &&
      !line.heading &&
      !line.bold &&
      sections.at(-1)?.kind === 'experience' &&
      previous !== undefined &&
      headsBlock(previous.text.trim());
    const kind = named === 'other' ? (setLike ? named : undefined) : roleLabel ? undefined : named;
    previous = line;
    const beside = kind === undefined && besideText !== false ? besideHeading(line) : undefined;
    if (kind !== undefined) {
      besideText ??= false;
      look ??= lookOf(line);
      sections.push({ kind, lines: [] });
    } else if (beside !== undefined) {
      besideText ??= true;
      sections.push({ kind: beside.kind, lines: [beside.rest] });
    } else {
      (sections.at(-1)?.lines ?? header).push(line);
    }
  }
  return { header, sections };
}

/**
 * A summary some resumes set under the name with no heading: from the header's first sentence
 * longer than a headline (eight words) that isn't contact details, the lines of its paragraph. A
 * sentence is prose, mostly lowercase words, so an address's abbreviations ("W. Elm St.") don't
 * make one; a line with an email, a phone or parts set apart ("Chicago, IL | ada.dev") is
 * contact details. A line joins while the one before it runs on, or when it's such a sentence
 * too; the first line that doesn't ends it, so a place after the paragraph ("Accra, Ghana") stays
 * the header's, and a header that runs on into roles gives only its first paragraph.
 */
function unheadedSummary(header: readonly ResumeLine[]): ResumeLine[] {
  const prose: ResumeLine[] = [];
  let runsOn = false;
  for (const line of header) {
    const text = line.text.trim();
    const contact =
      EMAIL.test(text) || phoneIn(text) !== undefined || text.split(SEPARATORS).length > 1;
    const words = text.split(/\s+/);
    const lowercase = words.filter((word) => /^\p{Ll}/u.test(word)).length;
    const sentence =
      words.length > 8 && lowercase * 2 >= words.length && /[.!?](?:\s|$)/.test(text);
    if (!contact && text !== '' && (runsOn || sentence)) {
      prose.push(line);
      runsOn = !/[.!?]$/.test(text);
    } else if (prose.length > 0) {
      break;
    }
  }
  return prose;
}

/**
 * The resume as a profile (SPEC 4.2), read by code, with no model: contact details, links, the
 * headline and summary, roles and degrees with their dates, projects, certifications, skills and
 * languages. What it can't read stays empty, never guessed
 * (SPEC 2.4); `unsure` says what it read but doubts, and why.
 */
export function parseResume(
  lines: readonly ResumeLine[],
  /** The file's name, whose words can say where a name set in spaced letters breaks. */
  { fileName = '' }: { fileName?: string } = {},
): ParsedResume {
  const { header: whole, sections } = sectionsOf(lines);
  const all = (kind: SectionKind) =>
    sections.filter((section) => section.kind === kind).flatMap((section) => section.lines);
  // With no summary section, a summary set in the header: its lines are no name,
  // headline or place, though an email, a phone or a link in them still counts.
  const unheaded = all('summary').length > 0 ? [] : unheadedSummary(whole);
  const header = whole.filter((line) => !unheaded.includes(line));
  const unsure: Unsure[] = [];
  const contactLines = [
    ...whole.map((line) => ({
      text: line.text,
      links: line.links ?? [],
      inContactSection: false,
      prose: unheaded.includes(line),
    })),
    ...all('contact').map(({ text, links = [] }) => ({
      text,
      links,
      inContactSection: true,
      prose: false,
    })),
  ];

  // Only the header and a contact section: a number in a bullet ("12 000 000 users") or a
  // reference's address further down isn't theirs. An email set as a link ("Email") is in its
  // address alone.
  const mailto = (address: string) => {
    const path = /^mailto:([^?]+)/i.exec(address)?.[1] ?? '';
    let decoded = path;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      // A broken escape: the address as it's written.
    }
    // The first address, when the link names more than one; none from a path that isn't one.
    return new RegExp(`^${EMAIL.source}`).exec(decoded)?.[0] ?? '';
  };
  const email =
    contactLines.map(({ text }) => EMAIL.exec(text)?.[0]).find(Boolean) ??
    contactLines.flatMap(({ links }) => links.map(mailto)).find(Boolean) ??
    '';
  const phone = contactLines.map(({ text }) => phoneIn(text)).find(Boolean) ?? '';
  const links: { kind: ReturnType<typeof linkKind>; url: string }[] = [];
  const add = (url: string) => {
    if (!links.some((link) => link.url === url)) links.push({ kind: linkKind(url), url });
  };
  let place: Place = { city: '', region: '', country: '' };
  let placeFound = false;
  for (const { text, links: targets, inContactSection, prose } of contactLines) {
    // A link's own address is what it opens, so it wins over the words it's set on, which can be
    // a label ("LinkedIn") or a shortened address; an address in the text with no link of its own
    // site over it still counts.
    const webTargets = targets.filter((target) => /^https?:\/\//i.test(target));
    for (const target of webTargets) add(target);
    for (const part of text.split(SEPARATORS)) {
      const url = EMAIL.test(part) ? undefined : LINK.exec(part)?.[0];
      if (url !== undefined && !webTargets.some((target) => siteOf(target) === siteOf(url))) {
        add(url);
      }
      const found =
        url === undefined && !placeFound && !prose
          ? placeIn(part.replace(PLACE_LABEL, ''), inContactSection)
          : undefined;
      if (found) {
        place = found;
        placeFound = true;
        if (COUNTRY_OR_STATE.has(found.region.toLowerCase()) && found.country === '') {
          unsure.push({ field: 'contact.location', reason: 'It may be a state or a country' });
        }
      }
    }
  }

  // The name: in the header, set apart as a heading (or in bold) first; else, where a sidebar was
  // read first, a heading that reads like a name outside the sections that hold roles. A document
  // title ("Curriculum Vitae") is never the name or the headline. A name in spaced letters takes its
  // words from the file's name, the email or a link, or stays run together and is marked unsure. A
  // name set a word to a line is read as one, without the symbols set around it for show.
  const hints = [fileName, email.split('@')[0] ?? '', ...links.map(({ url }) => url)];
  const headerParts = headerPartsOf(
    header.map((line) =>
      line.text
        .split(SEPARATORS)
        .flatMap((text) => nameAndTitle(text) ?? [text])
        .map((text) => {
          const bare = text.trim().replace(DECORATION, '').trim();
          const spaced = spacedOut(bare) ? spacedName(bare, hints) : undefined;
          return {
            text: spaced?.text ?? bare,
            setApart: line.heading || line.bold,
            runTogether: spaced?.broken === false,
          };
        })
        .filter(({ text }) => text !== '' && !DOCUMENT_TITLE.test(text)),
    ),
  );
  // A job title above the name ("PRODUCT DESIGNER") reads like a name too; another part is taken
  // over it when there is one, since some surnames are job words ("Tomi Driver"). Letters run
  // together come last, since a spaced-out label ("P R O D U C T  D E S I G N E R") is one too.
  const first = (fits: (part: (typeof headerParts)[number]) => boolean) =>
    headerParts.find((part) => fits(part) && !ROLE_ENDINGS.test(part.text)) ??
    headerParts.find(fits);
  const setApart =
    first((part) => part.setApart && looksLikeName(part.text)) ??
    headerParts.find((part) => part.setApart && part.runTogether);
  const plain = setApart ? undefined : first((part) => looksLikeName(part.text));
  const elsewhere =
    (setApart ?? plain)
      ? undefined
      : sections
          .filter(({ kind }) => !ROLE_SECTIONS.has(kind))
          .flatMap((section) => section.lines)
          .find((line) => line.heading && looksLikeName(line.text));
  const named = setApart ?? plain;
  let fullName = (named?.text ?? elsewhere?.text ?? '').trim();
  const inCapitals =
    fullName !== '' && fullName === fullName.toUpperCase() && fullName !== fullName.toLowerCase();
  if (inCapitals) fullName = fromCapitals(fullName);
  const doubt = elsewhere
    ? 'It wasn’t at the top'
    : plain
      ? 'It wasn’t set as a heading'
      : named?.runTogether === true
        ? 'Joined from spaced letters'
        : inCapitals
          ? 'Changed from all capitals'
          : undefined;
  if (doubt !== undefined) unsure.push({ field: 'contact.fullName', reason: doubt });

  // A headline: a short part of the header that is neither the name, contact details nor a place,
  // nor a word in spaced letters that isn't the name, which is a label ("L I N K S"), nor a line
  // that starts with a number (a street address, "9 years of experience"). Above the name it must
  // name a job, since labels sit there too ("OPEN TO WORK" over the name, as "DATA ANALYST" can);
  // below it, a phrase of two words or more is one as well ("Building tools for designers").
  const nameAt = named === undefined ? -1 : headerParts.indexOf(named);
  const headline =
    headerParts.find(
      (part, at) =>
        part !== named &&
        !part.runTogether &&
        part.text !== '' &&
        !LINK_LABEL.test(part.text) &&
        part.text.split(/\s+/).length <= 8 &&
        !EMAIL.test(part.text) &&
        !LINK.test(part.text) &&
        phoneIn(part.text) === undefined &&
        !part.text.includes(',') &&
        !/^\d/.test(part.text) &&
        (JOB_WORD.test(part.text) || (nameAt >= 0 && at > nameAt && /\s/.test(part.text))),
    )?.text ?? '';

  const summary = [...all('summary'), ...unheaded]
    .map(({ text }) => text.trim())
    .join(' ')
    .replace(/\s+/g, ' ');
  // A skills line may start with its group's label ("Tools: Figma, Sketch"), and a skill may wrap
  // onto the next line.
  const skills = [
    ...new Set(
      withoutProse(
        joinedWraps(all('skills').map(({ text }) => text)).map((text) => withoutLabel(text)),
      ).flatMap(itemsOf),
    ),
  ];
  // A line set as a heading there that names no language people speak isn't one: a footer in
  // large type at the page's end, such as a job title, falls under the last section.
  const languages = all('languages')
    .filter(({ text, heading }) => !heading || namesSpoken(text))
    .flatMap(({ text }) => itemsOf(text))
    .map((item) => {
      const [, name = item, inBrackets, afterDash] =
        /^(.+?)\s*(?:\((.+)\)|[:–-]\s+(.+))$/.exec(item) ?? [];
      return { name: name.trim(), proficiency: (inBrackets ?? afterDash ?? '').trim() };
    })
    // A level set on its own, on the next line or after a comma ("Swahili", then "C1"), is the
    // level of the language before it, when that one has none.
    .reduce<{ name: string; proficiency: string }[]>((read, language) => {
      const last = read.at(-1);
      if (last?.proficiency === '' && language.proficiency === '' && LEVEL.test(language.name)) {
        last.proficiency = language.name;
      } else {
        read.push(language);
      }
      return read;
    }, []);

  // A profile keeps 30 bullets of up to 1,000 characters each; resumes rarely come near either.
  const bullets = (highlights: string[]) =>
    highlights
      .map((highlight) => highlight.trim())
      .filter((highlight) => highlight !== '')
      .slice(0, 30)
      .map((highlight) => highlight.slice(0, 1000));
  const experience = blocksOf(all('experience'), { remarks: true }).map((block, index) => {
    const id = `experience-${String(index)}`;
    const {
      title,
      company,
      location,
      unsure: orderUnsure,
    } = titleAndCompany(block.heading, block.subtitle);
    if (orderUnsure) {
      unsure.push({
        field: `experience.${id}.title`,
        reason: 'Check which is the role and which the company',
      });
    }
    if (block.datesUnclear) {
      unsure.push({ field: `experience.${id}.dates`, reason: 'The dates were unclear' });
    }
    return {
      id,
      title,
      company,
      location: block.place === '' ? location : block.place,
      start: block.range?.start ?? null,
      end: block.range?.end ?? null,
      current: block.range?.current ?? false,
      // What the company line said after the company, if anything: "with the payments team".
      ...(block.about === undefined ? {} : { summary: block.about }),
      highlights: bullets(block.highlights),
    };
  });
  const degrees = colonBlocksOf(all('education')) ?? blocksOf(all('education'));
  const education = degrees.map((block, index) => {
    const id = `education-${String(index)}`;
    // A layout that names the school apart ("School: Field") leaves nothing to guess.
    const {
      degree,
      field,
      institution,
      grade,
      unsure: orderUnsure,
    } = block.school === undefined
      ? degreeAndSchool(block.heading, block.subtitle)
      : { ...degreeOf(block.heading), institution: block.school, unsure: false };
    if (orderUnsure) {
      unsure.push({
        field: `education.${id}.degree`,
        reason: 'Check which is the degree and which the school',
      });
    }
    if (block.datesUnclear) {
      unsure.push({ field: `education.${id}.dates`, reason: 'The dates were unclear' });
    }
    return {
      id,
      institution,
      degree,
      field,
      // Its class or score, when the course gave one after its field.
      ...(grade === undefined ? {} : { grade }),
      start: block.range?.start ?? null,
      end: block.range?.end ?? null,
      highlights: bullets(block.highlights),
    };
  });
  const projects = blocksOf(all('projects'), { boldStarts: true, places: false })
    .map((block) => ({ block, ...projectOf(block) }))
    .filter(({ name }) => name !== '')
    .map(({ block, name, url, summary }, index) => ({
      id: `project-${String(index)}`,
      name,
      url,
      summary,
      highlights: bullets(block.highlights),
      start: block.range?.start ?? null,
      end: block.range?.end ?? null,
    }));
  const certifications = certificationsOf(all('certifications').map(({ text }) => text)).map(
    (certification, index) => ({ id: `certification-${String(index)}`, ...certification }),
  );

  return {
    profile: {
      contact: { fullName, email, phone, location: place },
      headline,
      summary,
      experience,
      education,
      projects,
      certifications,
      links: links.map((link, index) => ({ id: `link-${String(index)}`, ...link })),
      skills: skills.map((name, index) => ({ id: `skill-${String(index)}`, name })),
      languages: languages.map((language, index) => ({
        id: `language-${String(index)}`,
        ...language,
      })),
    },
    unsure,
  };
}
