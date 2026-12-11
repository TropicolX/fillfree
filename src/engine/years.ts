import type { Field } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';

/*
 * Years of experience (SPEC 4.14's skill check: "never overstate"), worked out from the resume in
 * code: the skill a question asks about, the years the jobs that mention it span, and the answer a
 * field takes for them. Where the resume can't date a skill, there's no answer, and the question
 * is left to the person. Years in the kind of role applied for count the jobs the person's AI
 * names as that kind of work: code never takes a model's count.
 */

/** Words that ask about all their work rather than a skill, standing alone: "years of professional experience". */
const ALL_WORK = /^(professional|work|working|total|overall|full[- ]time)$/i;

/** Words that ask about their work relevant to the role: work like the role's. */
const RELEVANT = /^relevant$/i;

/**
 * Words that ask about their work in the company's industry. The resume doesn't say a company's
 * industry, so it gets no answer.
 */
const INDUSTRY = /^industry$/i;

/**
 * How a question names the kind of role applied for, an article before it dropped: "this type of
 * role", "a similar position", "roles like this", the role alone, or "this line of work" (never
 * work alone, which is all their work).
 */
const ROLE =
  /^(?:(?:(?:this|a|a similar|similar|same)\s+(?:(?:type|kind|sort|line)\s+of\s+)?)?(?:role|position)s?|(?:this|similar|same)\s+(?:(?:type|kind|sort|line)\s+of\s+)?work)(?:\s+like\s+(?:this|it)(?:\s+one)?)?$/i;

/** Words before a skill, or before their work, which qualify it: "professional harbour piloting". */
const QUALIFIER = /^(professional|relevant|total|industry|overall|full[- ]time)\s+/i;

/**
 * How a question asks about all their work, with nothing after it to narrow it: "years of
 * experience do you have?", "Years of professional experience", "…do you have in total?". "…do you
 * have at sea?" asks about some of it, and gets no answer.
 */
const ALL_WORK_ASKED =
  /\byears of\s+(?:(?:professional|work|working|total|overall|full[- ]time)\s+)*experience(?:\s+(?:do you have|have you had|have you got))?(?:\s+(?:in total|overall|altogether))?(?:,?\s+(?:excluding|not including|without) internships?)?\s*(?:[?.:(]|$)/i;

/** How a question leaves internships out of the years: "(excluding internships)". */
const WITHOUT_INTERNSHIPS =
  /\b(excluding|not including|without|except|other than|apart from)\s+(any\s+)?internships?\b|\binternships?\s+(excluded|not included|(do not|don['’]t) count)\b/i;

/**
 * A job that's an internship, by its title: "Deck intern", "Co-op student", and the names some
 * trades and countries give one: "Summer Analyst", "Industrial Placement", "Year in Industry".
 * "Placement" alone isn't one, since a placement officer finds other people work.
 */
const INTERNSHIP =
  /\b(interns?|internships?|co-?op|summer (analyst|associate)|(industrial|work|summer|sandwich|year-long) placement|placement (student|year)|year in industry)\b/i;

/** How a skill is named in a years question, the skill being the part each pattern captures. */
const NAMED: readonly RegExp[] = [
  /\bexperience (?:with|in|using|of)\s+(.+?)(?=\s*(?:\?|$|,|\.(?:\s|$)|\(|;| do you| have you| would you))/i,
  /\bexperience (?:do you have|have you had|have you got) (?:with|in|using)\s+(.+?)(?=\s*(?:\?|$|,|\.(?:\s|$)|\())/i,
  /\byears of\s+(.+?)\s+experience\b/i,
  /\byears of\s+(?!experience\b)(.+?)\s+(?:do you have|have you had|have you got)\b/i,
  /\byears (?:have you )?(?:worked with|been working with|used|been using)\s+(.+?)(?=\s*(?:\?|$|,|\.(?:\s|$)|\())/i,
];

/**
 * What a years question asks about: one skill, all their work, or their work in the kind of role
 * applied for, and whether it leaves their internships out.
 */
export type YearsAsked = ({ of: 'skill'; skill: string } | { of: 'all-work' } | { of: 'role' }) & {
  withoutInternships?: true;
};

/**
 * What a years-of-experience question asks about: the skill it names, or all their work where it
 * says so. Nothing where it can't be told: the question is then left to them, never answered with
 * all their years.
 */
export function yearsAsked(label: string): YearsAsked | undefined {
  const asked = askedAbout(label);
  return asked !== undefined && WITHOUT_INTERNSHIPS.test(label)
    ? { ...asked, withoutInternships: true }
    : asked;
}

/** What a years question asks about, its internships aside (`yearsAsked`). */
function askedAbout(label: string): YearsAsked | undefined {
  // Read without a colon or a mark after it, as the classifier reads it: "…with radar:" asks
  // about radar.
  const question = label.trim().replace(/[\s:*]+$/, '');
  for (const pattern of NAMED) {
    const named = pattern
      .exec(question)?.[1]
      ?.trim()
      .replace(/^the\s+/i, '');
    if (named === undefined || named === '') continue;
    const asked = namedAsked(named);
    // All their work only where nothing after it narrows it.
    return asked?.of === 'all-work' && !ALL_WORK_ASKED.test(question) ? undefined : asked;
  }
  return ALL_WORK_ASKED.test(question) ? { of: 'all-work' } : undefined;
}

/**
 * What the words a question names ask about. Qualifiers before a skill qualify it, and are
 * dropped. Before their work, it's all their work where none says some of it; their work in the
 * kind of role where one says relevant ("relevant work experience"), as the role names do; and no
 * answer where one says industry.
 */
function namedAsked(named: string): YearsAsked | undefined {
  let rest = named;
  let relevant = false;
  let industry = false;
  for (let found = QUALIFIER.exec(rest); found !== null; found = QUALIFIER.exec(rest)) {
    relevant ||= RELEVANT.test(found[1] ?? '');
    industry ||= INDUSTRY.test(found[1] ?? '');
    rest = rest.slice(found[0].length);
  }
  if (INDUSTRY.test(rest)) return undefined;
  if (RELEVANT.test(rest) || ROLE.test(rest)) return industry ? undefined : { of: 'role' };
  if (ALL_WORK.test(rest)) {
    if (industry) return undefined;
    return relevant ? { of: 'role' } : { of: 'all-work' };
  }
  return { of: 'skill', skill: rest };
}

/** How a question sets the years it wants: "3+ years", "at least 3 years", "3 or more years". */
const THRESHOLD: readonly RegExp[] = [
  /\b(\d+)\s*\+\s*years?\b/i,
  /\bat least (\d+) years?\b/i,
  /\b(\d+) (?:or more|plus) years?\b/i,
  /\bminimum (?:of )?(\d+) years?\b/i,
];

/** The years a question asks for at least, where it says. */
export function thresholdAsked(question: string): number | undefined {
  for (const pattern of THRESHOLD) {
    const found = pattern.exec(question)?.[1];
    if (found !== undefined) return Number(found);
  }
  return undefined;
}

/**
 * A partial date ("2021", "2021-04") as months since year 0. A year with no month is read as the
 * fewest months it could make: a start in its December, an end in its January, so a job from 2019
 * to 2021 counts one whole year, never two.
 */
const monthOf = (date: string, edge: 'start' | 'end'): number => {
  const [year = '0', month] = date.split('-');
  const known = month === undefined ? (edge === 'start' ? 12 : 1) : Number(month);
  return Number(year) * 12 + known - 1;
};

/** What carries a name on, so the name is part of a longer one: a letter, a digit, "+", "#", "&". */
const NAME_GOES_ON = String.raw`[\p{L}\p{N}+#&]`;

/** The same and a hyphen, for a name told by its capital: "Up-rated" isn't Up. */
const PROPER_GOES_ON = String.raw`[\p{L}\p{N}+#&-]`;

/** Whether words end where a sentence starts: at nothing, a stop, a colon, a dash or a bullet. */
const sentenceStartsAfter = (before: string) => /(?:^|[.!?:;•–—-])\s*$/u.test(before);

/**
 * Whether some words name a skill, as a name of its own: never inside a longer one ("Q" isn't "Q#"
 * or "Q&A"), and never an everyday word that only looks like it. A name of one or
 * two letters, or one word asked with a capital, is told by its capital, so it counts only where
 * the words write it with one that says so: not "up the mast" for Up, nor "Up-rated", nor "Anchor
 * chain renewed" starting a sentence. One with a capital past its first letter ("TideLog") says so
 * anywhere. Anything else counts in any case. Each of `texts` starts a sentence of its own.
 */
export const namesSkill = (texts: readonly string[], skill: string): boolean => {
  const name = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const proper = skill.length <= 2 || (/\p{Lu}/u.test(skill) && !/\s/.test(skill));
  const goesOn = proper ? PROPER_GOES_ON : NAME_GOES_ON;
  const named = new RegExp(`(?<!${goesOn})${name}(?!${goesOn})`, 'giu');
  return texts.some((words) =>
    [...words.matchAll(named)].some(
      ({ 0: found, index }) =>
        !proper ||
        /\p{Lu}/u.test(found.slice(1)) ||
        (/\p{Lu}/u.test(found) && !sentenceStartsAfter(words.slice(0, index))),
    ),
  );
};

/** Whether a job's own words (its title, summary and highlights) name a skill (`namesSkill`). */
const mentions = (job: Profile['experience'][number], skill: string): boolean =>
  namesSkill([job.title, job.summary, ...job.highlights], skill);

/** Whether a job counts for what a years question asks about (`monthsWith`). */
function counts(
  job: Profile['experience'][number],
  asked: YearsAsked,
  like: readonly string[],
): boolean {
  if (asked.withoutInternships === true && INTERNSHIP.test(job.title)) return false;
  if (asked.of === 'all-work') return true;
  return asked.of === 'role' ? like.includes(job.id) : mentions(job, asked.skill);
}

/**
 * The months their jobs span: those that name the skill, all of them where it asks about all
 * their work, or those `like` the role, by their ids, where it asks about the kind of role, less
 * their internships where it leaves them out, with any overlap counted once. A job they're in runs
 * to `now`; one with no end that they aren't in can't be dated, and counts for nothing. None
 * where no job can be counted: a skill only in the skills list has no dates, a role with no job
 * named like it has none, and fillfree never guesses them.
 */
export function monthsWith(
  profile: Profile | undefined,
  asked: YearsAsked,
  now: Date,
  like: readonly string[] = [],
): number | undefined {
  const jobs = (profile?.experience ?? []).filter((job) => counts(job, asked, like));
  const today = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const spans = jobs
    .flatMap((job) => {
      if (job.start === null) return [];
      const start = monthOf(job.start, 'start');
      const end = job.end === null ? (job.current ? today : undefined) : monthOf(job.end, 'end');
      return end === undefined ? [] : [[start, Math.max(end, start)]];
    })
    .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
  if (spans.length === 0) return undefined;
  let months = 0;
  let open: number[] | undefined;
  for (const [start = 0, end = 0] of spans) {
    if (open !== undefined && start <= (open[1] ?? 0)) {
      open[1] = Math.max(open[1] ?? 0, end);
      continue;
    }
    if (open !== undefined) months += (open[1] ?? 0) - (open[0] ?? 0);
    open = [start, end];
  }
  if (open !== undefined) months += (open[1] ?? 0) - (open[0] ?? 0);
  return months;
}

/** The whole years their jobs span, as `monthsWith` counts them. */
export function yearsWith(
  profile: Profile | undefined,
  asked: YearsAsked,
  now: Date,
): number | undefined {
  const months = monthsWith(profile, asked, now);
  return months === undefined ? undefined : Math.floor(months / 12);
}

/**
 * The months a choice's range holds, in its own unit: "Under 6 months" is up to 5
 * months, "1-2 years" from 12 to 35 months (two years and some is still two), "6+ years" from 72
 * on, "More than 3 years" from 37.
 */
function rangeOf(label: string): { low: number; high: number } | undefined {
  const words = label.toLowerCase();
  const numbers = [...words.matchAll(/\d+/g)].map(([found]) => Number(found));
  const [first, second] = numbers;
  if (first === undefined) return undefined;
  const inMonths = /\bmonths?\b/.test(words);
  const unit = inMonths ? 1 : 12;
  // The last month a number of years still covers: "2 years" runs to 35 months.
  const upTo = (count: number) => count * unit + (inMonths ? 0 : 11);
  if (/\b(less than|under|fewer than)\b/.test(words)) return { low: 0, high: first * unit - 1 };
  if (/\b(more than|over)\b/.test(words)) return { low: first * unit + 1, high: Infinity };
  if (/\+|\bor more\b|\bplus\b/.test(words)) return { low: first * unit, high: Infinity };
  return { low: first * unit, high: upTo(second ?? first) };
}

const YES = /^\s*yes\b/i;

/** How a question asks for a yes or no: "Do you have…", "Have you worked…", "I have…". */
const YES_OR_NO = /^\s*(?:(?:do|does|did|have|has|are|is|can|will|would)\b|i\s+have\b)/i;

/** Whether a question asks for a yes or no, not how many years. */
export const asksYesOrNo = (question: string): boolean => YES_OR_NO.test(question);

/** The answer a field takes for the months they have, as its question asks (`yearsAnswer`). */
export const yearsWords = (field: Field, months: number): string | undefined =>
  yearsAnswer(field, months, thresholdAsked(field.label), asksYesOrNo(field.label));

/**
 * The answer a field takes for the months they have (`monthsWith`), never more: a yes where it
 * asks for at least so many years and they have them; the choice whose range, in its own unit,
 * holds their months; or the whole years. A question asking for more years than they have gets no
 * answer, and is left to them. So does a yes or no asked in a box (`yesOrNo`), but for a yes they
 * have the years for: a number doesn't answer it.
 */
export function yearsAnswer(
  field: Field,
  months: number,
  threshold?: number,
  yesOrNo = false,
): string | undefined {
  const years = Math.floor(months / 12);
  const choices = field.options.map(({ label }) => label);
  if (choices.length > 0) {
    const yes = choices.find((label) => YES.test(label));
    if (threshold !== undefined && yes !== undefined) {
      return years >= threshold ? yes : undefined;
    }
    return choices.find((label) => {
      const range = rangeOf(label);
      return range !== undefined && months >= range.low && months <= range.high;
    });
  }
  // A box for words: a yes or no asked in it is a yes where they have the years, and theirs
  // where they haven't, or it doesn't say how many it asks for.
  if (yesOrNo) {
    const takesWords = ['text', 'longText', 'editable'].includes(field.kind);
    return takesWords && threshold !== undefined && years >= threshold ? 'Yes' : undefined;
  }
  // A box for words or a number: the number they have, though the form asks for more. Anything
  // else, a box to tick among them ("I have 3+ years…"), is left to them.
  return ['text', 'longText', 'editable', 'number'].includes(field.kind)
    ? String(years)
    : undefined;
}
