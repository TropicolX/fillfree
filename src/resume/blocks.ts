import { readRange, splitRange, type DateRange } from './dates';
import { degreeOf } from './roles';
import { BULLET, COMPANY_SUFFIX, COUNTRIES, LINK, ROLE_ENDINGS, SCHOOL } from './patterns';
import type { ResumeLine } from './text';

/** A role or a degree as the section sets it out: its heading, where, its dates, its bullets. */
export interface Block {
  /** "Senior Product Designer, Parcel" or "B.A. Design, Example University". */
  heading: string;
  /**
   * The heading's other half, on the line under a heading that names one thing: the title under a
   * company ("Parcel", "Senior Designer"), the company under a title, the degree under a school.
   */
  subtitle: string;
  /** From a line like "Osaka\t2021 to now". */
  place: string;
  /** The first link on a line of its own under the heading, such as a project's repository. */
  link: string;
  range: DateRange | undefined;
  /** It gave dates fillfree couldn't read ("Summer 2019"). */
  datesUnclear: boolean;
  /** The school, when the layout names it apart from the course, as "School: Field" does. */
  school?: string;
  /** What the line under the heading says after its other half: "with the payments team". */
  about?: string;
  highlights: string[];
}

const YEAR = /\b(?:19|20)\d{2}\b/;
/** Text made only of date words, readable or not: "Summer 2019 – Fall 2020", "Q3 2021". */
const DATE_WORDS =
  /^(?:\s|[-–—,.]|(?:\d{1,2}\/)?(?:19|20)\d{2}|q[1-4]|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?|summer|spring|autumn|fall|winter|early|mid|late|since|until|to|till|present|now|current|ongoing|today)+$/i;

/** A short line with no digits and no job title: a place, as in "Osaka" or "Portland, OR". */
const isPlace = (text: string) =>
  !/\d/.test(text) &&
  text.split(/\s+/).length <= 5 &&
  !SCHOOL.test(text) &&
  !text.split(',').some((part) => ROLE_ENDINGS.test(part.trim()));

/** Words a degree's notes use and a place's name doesn't: "First Class Honours", "Dean's List". */
const NOTE_WORDS =
  /\b(?:honou?rs?|list|awards?|prizes?|scholars?(?:hip)?|thesis|dissertation|valedictorian|distinction|merit|laude|class|gpa|grade)\b/i;

/** Whether a heading names one thing ("Parcel", "Senior Designer"), not two ("Designer, Parcel"). */
const namesOne = (heading: string) => !/,|\s(?:at|@)\s|\s[—–|·-]\s/i.test(heading);

/** Small words a name keeps in lowercase: "Head of Product", "Bachelor of Science in Statistics". */
const CONNECTORS = new Set([
  'of',
  'and',
  'the',
  'in',
  'for',
  'at',
  'to',
  'de',
  'du',
  'la',
  'le',
  'y',
  'e',
  'und',
  '&',
]);

/**
 * Whether a line reads as a name (a title, a company, a school or a degree) rather than a bullet:
 * a few words, each capitalised but for the small ones. "Parcel, Portland", "Head of Product" and
 * "B.Sc. Naval Architecture" do; "Led the checkout redesign" doesn't.
 */
function readsAsName(text: string): boolean {
  const words = text.split(/\s+/);
  return (
    words.length <= 6 &&
    words.every((word) => /^[\p{Lu}\d(]/u.test(word) || CONNECTORS.has(word.toLowerCase()))
  );
}

/** The words a remark after a company's name opens with: "including…", "with…", "clients…". */
const REMARK_START =
  /^(including|incl\.?|with|for|via|through|part of|now|formerly|acquired|a|an|the|clients?|customers?|working|on|at|in|under|contract|remote)\b/i;

/**
 * A name, then a remark after its comma, as a role's company line can be: "Kumo (YC W24), with the
 * payments team", "Freelance, for agencies in Accra". The remark opens as remarks do, so a bullet
 * with no glyph that starts with a list of verbs ("Designed, built and ran…") isn't one; nor is a
 * lone verb in the past a name ("Led, with two others, …").
 */
function remarkAfter(text: string): { name: string; about: string } | undefined {
  const comma = text.indexOf(',');
  if (comma <= 0) return undefined;
  const name = text.slice(0, comma).trim();
  const about = text.slice(comma + 1).trim();
  const verb = /^\p{Lu}\p{Ll}*ed$/u.test(name);
  return readsAsName(name) && !verb && REMARK_START.test(about) ? { name, about } : undefined;
}

/** Dates fillfree can't read, set out as dates: a year among nothing but date words. */
const unclearDates = (text: string) => YEAR.test(text) && DATE_WORDS.test(text.trim());

/** A line split at its first column gap (a tab, or a run of spaces): "Osaka", "2021 to now". */
function atGap(text: string): [string, string] | undefined {
  const gap = /\t| {2,}/.exec(text);
  return gap ? [text.slice(0, gap.index).trim(), text.slice(gap.index).trim()] : undefined;
}

/** The dates a line gives on their own, or after a place: "2014 to 2018", "Osaka\t2021 to now". */
function datesLine(text: string): { place: string; range: DateRange } | undefined {
  const found = splitRange(text);
  if (found === undefined || (found.before !== '' && !isPlace(found.before))) return undefined;
  return { place: found.before, range: found.range };
}

/**
 * A line that leads with its dates, as some templates set a role or a degree: "Mar 2021 – Present⇥
 * Product Designer, Kumo⇥Accra, Ghana", or "Mar 2021 – Present⇥Accra, Ghana" over its role. Its
 * dates, and the cells after them, less a comma left at a cell's end.
 */
function datesFirst(text: string): { range: DateRange; cells: string[] } | undefined {
  const [lead = '', ...rest] = text.split(/\t| {2,}| · | \| /).map((cell) => cell.trim());
  const cells = rest.map((cell) => cell.replace(/,$/, '')).filter((cell) => cell !== '');
  const range = cells.length > 0 ? readRange(lead) : undefined;
  return range ? { range, cells } : undefined;
}

/**
 * Whether a line can head a role or a degree: it reads as a name ("Product Designer, Kumo"), or it
 * holds its dates. A bullet doesn't, whatever marks it, or nothing.
 */
export const headsBlock = (text: string) =>
  readsAsName(text) || splitRange(text) !== undefined || datesFirst(text) !== undefined;

/**
 * A place that can't be a company: a town and its region or country ("Lagos, Nigeria", "Boston, MA,
 * USA", "Portugal, Remote"), or a way of working ("Remote"). A word alone, such as "Kumo", may be
 * either, so it isn't one; nor is a name with a company's suffix after its comma ("Kumo, Inc."),
 * nor a degree with a comma in it ("Master of Science, Distinction").
 */
const plainlyPlace = (text: string) =>
  isPlace(text) &&
  degreeOf(text).degree === '' &&
  ((text.includes(',') && !text.split(',').some((part) => COMPANY_SUFFIX.test(part.trim()))) ||
    /^(remote|hybrid|on-?site)$/i.test(text.trim()));

/**
 * A place for sure, where a line could be something else: a country ("Ghana"), a place that ends
 * with one ("Accra, Ghana", "Remote · Accra, Ghana"), or a way of working ("Remote"). A short list
 * such as "Elixir, Phoenix" passes `plainlyPlace` but not this.
 */
const surePlace = (text: string) =>
  COUNTRIES.has(text.trim().toLowerCase()) ||
  (plainlyPlace(text) &&
    (/^(remote|hybrid|on-?site)$/i.test(text.trim()) ||
      COUNTRIES.has(text.split(',').at(-1)?.trim().toLowerCase() ?? '')));

/**
 * A block's first bullet less a place set at the right of its row, which goes to the block when it
 * has none: "Planned the routes for 12 vans⇥Accra, Ghana", as some templates set a role's place.
 */
function placeOff(text: string, block: Block | undefined): string {
  const tab = text.lastIndexOf('\t');
  const right = tab === -1 ? '' : text.slice(tab + 1).trim();
  if (block?.place !== '' || block.highlights.length > 0 || !surePlace(right)) return text;
  block.place = right;
  return text.slice(0, tab).trim();
}

/** Whether a line can be the rest of a heading that wrapped: short and plain, with no mark or dates. */
const carriesHeading = (text: string) =>
  !BULLET.test(text) && datesFirst(text) === undefined && isPlace(text) && !/[.!?]$/.test(text);

/**
 * A line with its place after a gap over a line with its dates after one, as some templates set a
 * role or a degree: "Kumo⇥Lagos, Nigeria" over "Product Designer⇥Apr 2021 - Present", or "University
 * of Lagos⇥Lagos, Nigeria" over "B.Sc. Architecture⇥Expected 2028". The dated line names the
 * heading; the line above it is the heading's other half.
 */
function pairAt(
  text: string,
  next: string | undefined,
): { heading: string; subtitle: string; place: string; range: DateRange } | undefined {
  const gap = atGap(text);
  const dated = next === undefined || BULLET.test(next) ? undefined : splitRange(next);
  if (!gap || !plainlyPlace(gap[1]) || !dated || dated.before === '') return undefined;
  return { heading: dated.before, subtitle: gap[0], place: gap[1], range: dated.range };
}

/**
 * A role or a degree set out a line each from `at`: its heading, its other half, its place if it
 * gives one, then its dates, as some templates set them ("Product Designer", "KUMO", "ACCRA,
 * GHANA", "03/2021 TO PRESENT"), with how many lines it takes. The two halves read as names, and
 * the second isn't a place, or a role set as its title, place and dates would take its place for
 * its company.
 */
function stackAt(
  texts: readonly string[],
  at: number,
):
  | { heading: string; subtitle: string; place: string; range: DateRange; length: number }
  | undefined {
  const [heading, subtitle, third, fourth] = texts.slice(at, at + 4);
  if (heading === undefined || subtitle === undefined || third === undefined) return undefined;
  const named = (text: string) => !BULLET.test(text) && readsAsName(text) && !splitRange(text);
  if (!named(heading) || !named(subtitle) || plainlyPlace(subtitle)) return undefined;
  const dated = datesLine(third);
  if (dated) return { heading, subtitle, place: dated.place, range: dated.range, length: 3 };
  const after = fourth === undefined ? undefined : datesLine(fourth);
  if (plainlyPlace(third) && after?.place === '') {
    return { heading, subtitle, place: third, range: after.range, length: 4 };
  }
  return undefined;
}

/** A line of dates that can't be read, alone or after a place: "Osaka\tSummer 2019". */
function unclearDatesLine(text: string): { place: string } | undefined {
  if (unclearDates(text)) return { place: '' };
  const parts = atGap(text);
  return parts && isPlace(parts[0]) && unclearDates(parts[1]) ? { place: parts[0] } : undefined;
}

/** Whether two lines are a school and its degree, in either order, as a degree is set a line each. */
function schoolAndDegree(one: string, other: string): boolean {
  return (
    (SCHOOL.test(one) && degreeOf(other).degree !== '') ||
    (degreeOf(one).degree !== '' && SCHOOL.test(other))
  );
}

const newBlock = (heading: string, fields: Partial<Block> = {}): Block => ({
  heading,
  subtitle: '',
  place: '',
  link: '',
  range: undefined,
  datesUnclear: false,
  highlights: [],
  ...fields,
});

/**
 * Splits an experience or education section into blocks, one per role or degree. A block starts
 * at a line with dates after a column gap ("Data Analyst, Bolu Stores\t2020 to now"), or at a line
 * followed by its dates ("Product Designer, Kumo", then "Osaka\t2021 to now"). Which of the two a
 * section does is read from its first line, since "Lagos Business School\t2019 to 2020" can be a
 * heading or, under a role, its place. Where headings carry their dates, the line under one that
 * names a single thing (a company, a school, a title) is its other half when it reads as a name. Dates it can't read
 * still start or close a block, marked unclear. Every other line is a bullet of the block above
 * it, and a line that starts in lowercase carries on the bullet before it. With `boldStarts`, as
 * for projects, which often have no dates, a line set in bold or as a heading starts one too.
 */
export function blocksOf(
  lines: readonly ResumeLine[],
  {
    boldStarts = false,
    remarks = false,
    places = true,
  }: {
    boldStarts?: boolean;
    /** Roles only: a company line's remark after its name goes to the block's `about`. */
    remarks?: boolean;
    /** Whether a block is somewhere: roles and degrees are, projects aren't. */
    places?: boolean;
  } = {},
): Block[] {
  const blocks: Block[] = [];
  const kept = lines.filter(({ text }) => text.trim() !== '');
  const texts = kept.map(({ text }) => text.trim());
  const first = texts.find((text) => !BULLET.test(text)) ?? '';
  const firstGap = atGap(first);
  // Dates after the first line's gap, whether or not fillfree can read them.
  // A section that opens with a line that leads with its dates is set out so throughout, and
  // only there is such a line a block's: elsewhere "2019⇥Dean's List" is a note.
  const leading = datesFirst(first) !== undefined;
  const datedHeadings =
    (splitRange(first)?.before ?? '') !== '' ||
    (firstGap !== undefined && unclearDates(firstGap[1])) ||
    leading;
  // A section that starts with a line and its place over a line and its dates is set out in such
  // pairs, read from its first two lines as above.
  const pairs = !datedHeadings && pairAt(first, texts[texts.indexOf(first) + 1]) !== undefined;
  // And one that starts with a role set out a line each is set out so throughout.
  const stacked = !datedHeadings && !pairs && stackAt(texts, texts.indexOf(first)) !== undefined;
  // Blocks whose other half is a school's degree, or a degree's school, set a line each.
  const halved = new WeakSet<Block>();
  // Blocks that mark their bullets, and what the line above was: a bullet's text, a mark alone on
  // its line (whose text comes next), or something else.
  const marked = new WeakSet<Block>();
  let above: 'text' | 'mark' | 'other' = 'other';
  for (let i = 0; i < texts.length; i++) {
    const text = texts[i] ?? '';
    const under = above;
    above = 'other';
    const setApart = boldStarts && (kept[i]?.bold === true || kept[i]?.heading === true);
    const current = blocks.at(-1);
    const pair = pairs ? pairAt(text, texts[i + 1]) : undefined;
    if (pair) {
      blocks.push(
        newBlock(pair.heading, { subtitle: pair.subtitle, place: pair.place, range: pair.range }),
      );
      i++;
      continue;
    }
    const stack = stacked ? stackAt(texts, i) : undefined;
    if (stack) {
      const { heading, subtitle, place, range, length } = stack;
      blocks.push(newBlock(heading, { subtitle, place, range }));
      i += length - 1;
      continue;
    }
    if (BULLET.test(text)) {
      // A glyph alone on its line, as PDFs often set it, has its text on the next line.
      const bullet = text.replace(BULLET, '').trim();
      if (current) marked.add(current);
      if (bullet !== '') current?.highlights.push(places ? placeOff(bullet, current) : bullet);
      above = bullet === '' ? 'mark' : 'text';
      continue;
    }
    // A line that leads with its dates starts a block: the role or degree after them, then its
    // place. Dates and a place alone are the role's on the next line, unless that line is a place
    // for sure and this one isn't: then this is the role ("Courier, Swift Parcels", with no word
    // that says it's a job) and the line under it its place.
    const lead = leading ? datesFirst(text) : undefined;
    if (lead) {
      const [named = '', ...where] = lead.cells;
      const below = texts[i + 1];
      if (
        where.length === 0 &&
        plainlyPlace(named) &&
        below !== undefined &&
        !BULLET.test(below) &&
        datesFirst(below) === undefined &&
        (surePlace(named) || !surePlace(below))
      ) {
        const [heading = below] = below.split(/\t| {2,}/);
        blocks.push(newBlock(heading.trim(), { range: lead.range, place: named }));
        i++;
      } else if (
        where.length === 0 &&
        text.endsWith(',') &&
        below !== undefined &&
        carriesHeading(below)
      ) {
        // The line wrapped after a comma, and what's under it is the rest: a place, when it's one
        // for sure and the heading already names two things ("B.Sc. Geography, Example State
        // University," over "Ghana"), or else more of the heading ("Senior Product Designer," over
        // "Kumo").
        const place = places && !namesOne(named) && surePlace(below) ? below : '';
        blocks.push(
          newBlock(place === '' ? `${named}, ${below}` : named, { range: lead.range, place }),
        );
        i++;
      } else {
        blocks.push(newBlock(named, { range: lead.range, place: where.join(', ') }));
      }
      continue;
    }
    // A school and its degree a line each, in either order, before any dates or bullets
    // ("Example State University", "B.Sc. Statistics", "Ibadan, Nigeria"): the degree is the school's
    // other half, with the dates it may carry after a gap, and a plain place after them is where
    // it is, not a bullet.
    const bare =
      current !== undefined &&
      current.range === undefined &&
      !current.datesUnclear &&
      current.highlights.length === 0;
    const dated = splitRange(text);
    const half = dated && dated.before !== '' ? dated.before : text;
    if (bare && current.subtitle === '' && schoolAndDegree(current.heading, half)) {
      current.subtitle = half;
      if (half !== text && dated) current.range = dated.range;
      halved.add(current);
      continue;
    }
    if (
      current !== undefined &&
      halved.has(current) &&
      current.place === '' &&
      current.highlights.length === 0 &&
      plainlyPlace(text)
    ) {
      current.place = text;
      continue;
    }
    // A place with no comma, then the degree's dates on a line of their own, as a degree set out a
    // line each can end: "Master of Public Health", "Example State University", "Kano", "2021".
    // A note there, such as a class or a list, is no place but the degree's note, before its dates.
    // The next degree over its own dates is neither, though its name holds a note's word ("Bachelor
    // of Arts with Honours").
    const dates = texts[i + 1] === undefined ? undefined : datesLine(texts[i + 1] ?? '');
    const note = NOTE_WORDS.test(text);
    if (
      current !== undefined &&
      halved.has(current) &&
      current.place === '' &&
      current.range === undefined &&
      !current.datesUnclear &&
      current.highlights.length === 0 &&
      degreeOf(text).degree === '' &&
      (note || isPlace(text)) &&
      dates?.place === ''
    ) {
      if (note) current.highlights.push(text);
      else current.place = text;
      current.range = dates.range;
      i++;
      continue;
    }
    // The next degree set out the same way, after a place or bullets or neither, is read whole:
    // its school and degree are this line and the next, with the dates either carries.
    const next = texts[i + 1];
    const nextDated = next === undefined ? undefined : splitRange(next);
    const nextHalf = nextDated && nextDated.before !== '' ? nextDated.before : next;
    if (
      current !== undefined &&
      halved.has(current) &&
      next !== undefined &&
      nextHalf !== undefined &&
      !BULLET.test(next) &&
      schoolAndDegree(half, nextHalf)
    ) {
      const range =
        (half !== text ? dated?.range : undefined) ??
        (nextHalf !== next ? nextDated?.range : undefined);
      const block = newBlock(half, { subtitle: nextHalf, range });
      halved.add(block);
      blocks.push(block);
      i++;
      continue;
    }
    const waiting =
      current !== undefined &&
      current.range === undefined &&
      !current.datesUnclear &&
      current.highlights.length === 0;
    const own = datedHeadings ? undefined : datesLine(text);
    const unclear = datedHeadings ? undefined : unclearDatesLine(text);
    if (waiting && own) {
      current.place = own.place;
      current.range = own.range;
      continue;
    }
    if (waiting && unclear) {
      current.place = unclear.place;
      current.datesUnclear = true;
      continue;
    }
    // A place on its own line under a heading that carries its dates and has both its halves, before
    // any bullet, is the block's: "Operations Lead — Swift Parcels⇥2019 to 2021" over "Accra, Ghana".
    // Under a title or a company alone, the line is its other half ("Parcel, Portland").
    if (
      places &&
      datedHeadings &&
      current?.place === '' &&
      current.highlights.length === 0 &&
      (current.subtitle !== '' || !namesOne(current.heading)) &&
      surePlace(text)
    ) {
      current.place = text;
      continue;
    }
    const withDates = splitRange(text);
    const gap = atGap(text);
    const nextIsDates =
      !datedHeadings &&
      next !== undefined &&
      !BULLET.test(next) &&
      (datesLine(next) !== undefined || unclearDatesLine(next) !== undefined);
    // It may name its other half and say more after a comma: "Kumo (YC W24), with the payments team".
    const remarked = remarks ? remarkAfter(text) : undefined;
    const isSubtitle =
      datedHeadings &&
      current?.subtitle === '' &&
      current.highlights.length === 0 &&
      namesOne(current.heading) &&
      (readsAsName(text) || remarked !== undefined);
    if (withDates && withDates.before !== '') {
      blocks.push(newBlock(withDates.before, { range: withDates.range }));
    } else if (gap && unclearDates(gap[1])) {
      blocks.push(newBlock(gap[0], { datesUnclear: true }));
    } else if (isSubtitle && !setApart) {
      if (remarked && !readsAsName(text)) {
        current.subtitle = remarked.name;
        current.about = remarked.about;
      } else {
        current.subtitle = text;
      }
    } else if (nextIsDates || current === undefined || setApart) {
      blocks.push(newBlock(text));
    } else if (LINK.test(text) && !/\s/.test(text)) {
      // A link on a line of its own, such as a portfolio or a repository, isn't a bullet.
      if (current.link === '') current.link = text;
    } else if (/^\p{Lu}/u.test(text) && PART_LABEL.test(text)) {
      // A label for a part of the role ("Projects", "Key achievements:") says nothing itself. In
      // lowercase, the same word is a bullet that wrapped ("…to shared" over "work").
    } else if (
      current.highlights.length > 0 &&
      under !== 'mark' &&
      carriesOn(text, current.highlights.at(-1) ?? '', {
        under: under === 'text',
        marked: marked.has(current),
        setApart: kept[i]?.bold === true || kept[i]?.heading === true,
      })
    ) {
      const last = current.highlights.length - 1;
      current.highlights[last] = `${current.highlights[last] ?? ''} ${text}`;
      above = 'text';
    } else {
      current.highlights.push(places ? placeOff(text, current) : text);
      above = 'text';
    }
  }
  return blocks;
}

/**
 * Where a phrase doesn't end: a comma, an open bracket, "&", or a word like "and" or "with" after a
 * space ("buy-in" and "add-on" end where they should). A bullet that stops at one runs on.
 */
const RUNS_ON =
  /(?:[,(&]|(?:^|\s)(?:and|or|nor|but|of|the|a|an|to|for|with|in|on|at|by|from|into|onto|via|using|including|across|between|through|than|as|such|per|its|their|our|his|my|your|whose|which|that|who|while|whereas|both|either))$/;
/** A label for a part of a role, alone on its line: "Projects", "Key achievements:", "MAIN DUTIES". */
const PART_LABEL =
  /^(?:(?:key|main|major|core|notable|selected)\s+)?(?:projects?|responsibilities|duties|achievements?|accomplishments?|highlights?|results|impact|contributions?|work)\s*:?$/i;
/** A line that opens with a label of its own: "Tools used: Figma, Miro". */
const LABELLED = /^[^:,.;()]{1,30}:\s/;
/** The end of a sentence: a bullet that ends so is whole, and the line under it starts another. */
const SENTENCE_END = /[.!?]["”’)]?$/;

/** Whether a text opens more brackets than it closes, as a bullet cut inside one does. */
const leftOpen = (text: string) =>
  (text.match(/\(/g)?.length ?? 0) > (text.match(/\)/g)?.length ?? 0) ||
  (text.match(/\[/g)?.length ?? 0) > (text.match(/\]/g)?.length ?? 0);

/**
 * Whether a line carries on the bullet above it, as a bullet that wraps onto the next line does. It
 * does when it starts in lowercase. Right under the bullet's text, and not set apart in bold or as a
 * heading, it does when the bullet stops mid-phrase or inside a bracket; or when the bullet has a
 * mark and hasn't ended its sentence, and the line has none and doesn't open with a label of its
 * own ("Tools used: Figma").
 */
function carriesOn(
  text: string,
  bullet: string,
  { under, marked, setApart }: { under: boolean; marked: boolean; setApart: boolean },
): boolean {
  if (/^\p{Ll}/u.test(text)) return true;
  if (!under || setApart) return false;
  if (RUNS_ON.test(bullet) || leftOpen(bullet)) return true;
  return marked && !SENTENCE_END.test(bullet) && !LABELLED.test(text);
}

/** Labels a degree's notes go under, which a year in brackets doesn't make a degree. */
const NOTE_LABEL =
  /^(honou?rs|awards?|thesis|dissertation|coursework|relevant coursework|courses|modules|activities|societies|clubs|achievements?|gpa|grades?|minor|major|focus|concentration|projects?|research|publications?|scholarships?|distinctions?)$/i;

/**
 * A degree written on one line as some resumes do, "School: Field [2017]: what it covered": its
 * parts, when the first names a school, or a year in brackets follows the field and the first isn't
 * a note's label; so "Coursework: Surveying" and "Honors: Dean's List (2016)" stay notes. And
 * only when the line shows it's a degree (a year in brackets, what it covered, or a degree's name),
 * with no dates where the field goes: "Stanford University: Sep 2018 – Jun 2022" and "University of
 * Lagos: Lagos, Nigeria" are a school's line over its degree, read as blocks are.
 */
function colonDegree(
  text: string,
): { school: string; course: string; range: DateRange | undefined; note: string } | undefined {
  const found =
    /^([^:]+):\s+([^:[\]]+?)(?:\s*[[(](\d{4}(?:\s*[-–—]\s*\d{4})?)[\])])?(?::\s*(.+))?$/.exec(text);
  const [, school = '', course = '', years, note = ''] = found ?? [];
  const named = SCHOOL.test(school) || (years !== undefined && !NOTE_LABEL.test(school.trim()));
  const degreeShown = years !== undefined || note.trim() !== '' || degreeOf(course).degree !== '';
  const dates = readRange(course) !== undefined || unclearDates(course);
  if (!found || !named || !degreeShown || dates) return undefined;
  return {
    school: school.trim(),
    course: course.trim(),
    range: years === undefined ? undefined : readRange(years),
    note: note.trim(),
  };
}

/**
 * Splits an education section written one degree a line ("School: Field [2017]: what it covered")
 * into blocks: each such line starts one, headed by its course, with its school and year, and what
 * it covered is its first bullet; the lines under it are its bullets, a line in lowercase carrying on the one
 * before. Nothing, when the section's first line isn't written that way.
 */
export function colonBlocksOf(lines: readonly ResumeLine[]): Block[] | undefined {
  const texts = lines.map(({ text }) => text.trim()).filter((text) => text !== '');
  const [first] = texts;
  if (first === undefined || BULLET.test(first) || colonDegree(first) === undefined)
    return undefined;
  const blocks: Block[] = [];
  for (const text of texts) {
    // A bulleted line is a note, though it's written as one ("• Honors: Dean's List (2016)").
    const degree = BULLET.test(text) ? undefined : colonDegree(text);
    const current = blocks.at(-1);
    if (degree) {
      blocks.push(
        newBlock(degree.course, {
          school: degree.school,
          range: degree.range,
          highlights: degree.note === '' ? [] : [degree.note],
        }),
      );
    } else if (current && /^\p{Ll}/u.test(text) && current.highlights.length > 0) {
      const last = current.highlights.length - 1;
      current.highlights[last] = `${current.highlights[last] ?? ''} ${text}`;
    } else {
      current?.highlights.push(text.replace(BULLET, '').trim());
    }
  }
  return blocks;
}
