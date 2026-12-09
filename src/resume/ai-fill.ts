import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { Profile } from '../profiles/profile';
import type { Unsure } from './parse';

/*
 * The model's fill (SPEC 4.1, step 3). Once an AI is connected, the resume's
 * text goes to it once, with the parts code left empty or doubted, and nothing else to do. Every
 * value it gives back must be in the resume, inside the words it quotes, or code drops it (SPEC
 * 2.4: never invent), and each part it fills is marked for the person to check, as code's own
 * doubts are.
 */

/** Marked on a part the model filled, for "check your profile". */
export const FILLED_BY_AI = 'Your AI filled this in';

/** One thing to ask the model: the fields an answer may fill, what code read there, and why. */
export interface Ask {
  /** The fields: `contact.fullName`, `experience.experience-1.title`, `skills`. */
  fields: readonly string[];
  /** What code read there, for the model: `title "Parcel", company "Senior Designer"`. */
  read: string;
  /** Why it's asked: code's doubt, or that nothing was read. */
  why: string;
  /** Where the summary keeps the doubt, replaced once filled: `experience.experience-1.dates`. */
  marks: string;
}

/** One part the model filled: the field, its value, and the resume's words it came from. */
export interface Fill {
  field: string;
  value: string;
  quote: string;
}

const NOTHING = 'nothing was read';
const PARTLY = 'part of it was missing';
const quoted = (text: string) => (text === '' ? 'nothing' : `"${text}"`);

/**
 * What to ask the model about: the name, headline, summary and skills when code read none; a role
 * or a degree whose halves code doubted or missed; and dates code couldn't read.
 */
export function asksFor(profile: Profile, unsure: readonly Unsure[]): Ask[] {
  const doubt = (field: string) => unsure.find((entry) => entry.field === field)?.reason;
  const asks: Ask[] = [];
  const ask = (fields: string[], read: string, why: string | undefined, marks: string) => {
    if (why !== undefined) asks.push({ fields, read, why, marks });
  };
  const { fullName } = profile.contact;
  ask(
    ['contact.fullName'],
    quoted(fullName),
    fullName === '' ? NOTHING : doubt('contact.fullName'),
    'contact.fullName',
  );
  ask(['headline'], 'nothing', profile.headline === '' ? NOTHING : undefined, 'headline');
  ask(['summary'], 'nothing', profile.summary === '' ? NOTHING : undefined, 'summary');
  for (const role of profile.experience) {
    const at = `experience.${role.id}`;
    const missing = role.title === '' || role.company === '' ? PARTLY : undefined;
    ask(
      [`${at}.title`, `${at}.company`],
      `title ${quoted(role.title)}, company ${quoted(role.company)}`,
      doubt(`${at}.title`) ?? missing,
      `${at}.title`,
    );
    ask([`${at}.start`, `${at}.end`], 'no dates', doubt(`${at}.dates`), `${at}.dates`);
  }
  for (const degree of profile.education) {
    const at = `education.${degree.id}`;
    const missing = degree.degree === '' || degree.institution === '' ? PARTLY : undefined;
    ask(
      [`${at}.degree`, `${at}.field`, `${at}.institution`],
      `degree ${quoted(degree.degree)}, field ${quoted(degree.field)}, school ${quoted(degree.institution)}`,
      doubt(`${at}.degree`) ?? missing,
      `${at}.degree`,
    );
    ask([`${at}.start`, `${at}.end`], 'no dates', doubt(`${at}.dates`), `${at}.dates`);
  }
  ask(['skills'], 'nothing', profile.skills.length === 0 ? NOTHING : undefined, 'skills');
  return asks;
}

/** The model's answer: each part it could fill from the resume, with the words it came from. */
export const FillAnswer = z.object({
  fills: z.array(z.object({ field: z.string(), value: z.string(), quote: z.string() })),
});

const SYSTEM =
  "You fill in parts of a person's profile that fillfree's own reading of their resume missed or " +
  'was unsure of. Use only what the resume says. Copy each value as the resume writes it, and give ' +
  "the resume's exact words it is in as the quote. When the resume doesn't say, leave the field " +
  'out: never guess, infer, translate or complete anything.';

const DATES =
  'Dates are a year (2021), or a year and month (2021-04) only where the resume names the month. ' +
  'For a role or a degree still going, the end is "present".';

/** The task that asks the model to fill `asks` from the resume's `text`. */
export function fillTask(text: string, asks: readonly Ask[]): Task<Fill[]> {
  const lines = asks.map(
    ({ fields, read, why }) => `- ${fields.join(', ')}: read ${read} (${why})`,
  );
  const task = [
    'The parts to fill, each with what fillfree read and why it asks:',
    ...lines,
    `${DATES} For skills, give one fill per skill.`,
    'Answer with fills: the field exactly as listed, the value, and the quote.',
  ].join('\n');
  return {
    name: 'fill resume gaps',
    // A whole resume, and a fixed shape back: Chrome's built-in AI is too small for it.
    needs: { strong: true, structured: true, inputTokens: Math.ceil(text.length / 3) + 800 },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task,
          pages: [{ source: 'the resume the person gave fillfree', text }],
        }),
        name: 'resume_fills',
        schema: FillAnswer,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value.fills,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/** Text as it's compared: lowercase, one space between words, one kind of dash and of quote mark. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

/** Each month as resumes write it, short or in full, as the date reader takes them. */
const MONTHS = [
  'jan(?:uary)?',
  'feb(?:ruary)?',
  'mar(?:ch)?',
  'apr(?:il)?',
  'may',
  'june?',
  'july?',
  'aug(?:ust)?',
  'sep(?:t(?:ember)?)?',
  'oct(?:ober)?',
  'nov(?:ember)?',
  'dec(?:ember)?',
];
const NOW = /\b(now|present|today|current|ongoing)\b/i;

/**
 * Whether a date is written in its quote: its year, and its month where it gives one, as a whole
 * word right before that year ("Jun 2019", "June, 2019") or in numbers ("06/2019", "2019-06").
 * "Junior Designer, 2019" names no month.
 */
function datedIn(value: string, quote: string): boolean {
  if (value === 'present') return NOW.test(quote);
  const date = /^(\d{4})(?:-(\d{2}))?$/.exec(value);
  if (!date) return false;
  const [, year = '', month] = date;
  if (!new RegExp(String.raw`\b${year}\b`).test(quote)) return false;
  if (month === undefined) return true;
  const name = MONTHS[Number(month) - 1];
  const number = String(Number(month));
  return (
    name !== undefined &&
    (new RegExp(String.raw`\b${name}\b\.?,?\s+${year}\b`, 'i').test(quote) ||
      new RegExp(String.raw`\b0?${number}/${year}\b|\b${year}-${month}\b`).test(quote))
  );
}

/**
 * The fills code accepts (SPEC 2.4: never invent). Each is for a field that was asked, its quote is
 * in the resume, and its value is in its quote: a date's year, and its month where it gives one. A
 * field takes its first value; skills take any number, none twice.
 */
export function checkedFills(text: string, asks: readonly Ask[], fills: readonly Fill[]): Fill[] {
  const asked = new Set(asks.flatMap(({ fields }) => fields));
  const resume = plain(text);
  const kept: Fill[] = [];
  for (const { field, value: given, quote } of fills) {
    const value = given.trim();
    const words = plain(quote);
    if (!asked.has(field) || value === '' || words === '' || !resume.includes(words)) continue;
    const date = /\.(start|end)$/.exec(field)?.[1];
    const inQuote =
      date === undefined
        ? words.includes(plain(value))
        : datedIn(value, quote) && !(date === 'start' && value === 'present');
    const again = kept.some((other) =>
      field === 'skills'
        ? other.field === 'skills' && plain(other.value) === plain(value)
        : other.field === field,
    );
    if (inQuote && !again) kept.push({ field, value, quote });
  }
  return kept;
}
