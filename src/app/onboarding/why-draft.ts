import { buildMessages } from '../../ai/prompt';
import type { Task } from '../../ai/run-task';
import type { Profile } from '../../profiles/profile';
import { areaIn, WANTS } from './why';

type Experience = Profile['experience'][number];

/**
 * What the person's AI is told to do with the why card's taps, line and their work (SPEC 4.14): one
 * want, said the way they'd say it, with a fact from their own work behind it, and the job only
 * where its posting answers a want. Every fact comes from what they gave (SPEC 2.4).
 */
export const WHY_SYSTEM = [
  'You write one answer on a job application, in the applicant’s own voice, to the question "What are you looking for in your next role?".',
  'It should sound like the person talking to a hiring manager: warm, plain and specific, one short paragraph that flows, not a list. One to three short sentences, as few as it takes, under 70 words in all. Never pad: with little to say, say it briefly.',
  'Lead with one want, not a list: their own words if they wrote any, in their wording; else their mission or impact, by what they said it is about; else the pick that matters most. Fold in at most one other pick. Never drop what they said their mission or impact is about. If they picked a mission but didn’t say what it’s about, leave the mission out: a mission with no name reads as filler.',
  'Then, only if a detail from their work history clearly shows where that want comes from (they want to lead, and they trained new hires; they want room to grow, and they moved from one role into a bigger one), add it in a few plain words. If no detail does, add none: a detail that doesn’t explain the want makes the answer read oddly.',
  'Last, only if a job posting is given and it names something that clearly answers one of their wants (wanting to lead, and leads that rotate; wanting flexibility, and flexible hours; a mission, and a company doing that work), add one more line that starts with "For this job:" and holds one plain sentence about the job alone, the detail and the want it answers, in their voice, as they’d say it, not in the posting’s words. It says nothing about their past work. If no detail clearly answers one of their wants, add no such line. Never write "your posting says" or "the posting mentions". The company is never named before that line.',
  'Use only the facts given: their picks, their own words, their work history and the posting. Do not interpret their history: no "I found", "I learned", "I’ve seen", "I know how to" or "which taught me", and no feelings, strengths or reasons they did not give. Do not praise the company beyond what the posting says.',
  'Write in the first person throughout. Use contractions and everyday words, and don’t start every sentence with "I". No buzzwords (passionate, thrive, leverage, dynamic, fast-paced, synergy, excited) and no exclamation marks.',
  'Reply with the answer alone.',
].join(' ');

/** The longest draft taken: a few sentences, as the form's box shows them. */
const LONGEST = 600;

/**
 * A point as one clause of a line: no full stop of its own, and a long one cut where a clause or a
 * word ends, never inside a bracket, so the AI isn't handed half a list.
 */
function clause(point: string): string {
  const whole = point.trim().replace(/[.;,]+$/, '');
  if (whole.length <= 160) return whole;
  const cut = whole.slice(0, 160);
  const end = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '));
  const words = (end > 60 ? cut.slice(0, end) : cut.slice(0, cut.lastIndexOf(' '))).trim();
  const open = words.lastIndexOf('(');
  const closed = open > words.lastIndexOf(')') ? words.slice(0, open) : words;
  return closed.trim().replace(/[.;,]+$/, '');
}

/** A role's years: "2021 to now", "2017 to 2021", or as much as it gives. */
function yearsOf(role: Experience): string {
  const from = role.start?.slice(0, 4);
  const to = role.current ? 'now' : role.end?.slice(0, 4);
  if (from !== undefined && to !== undefined) return `, ${from} to ${to}`;
  return from === undefined ? '' : `, from ${from}`;
}

/**
 * Their work, as the answer may draw on it: the two latest roles, each with its years and up to two
 * of its points, so a sentence can show where a want comes from. Nothing beyond the profile.
 */
export function historyOf(experience: readonly Experience[]): string {
  const recency = (role: Experience) => (role.current ? '9999' : (role.end ?? role.start ?? ''));
  return [...experience]
    .sort((one, other) => recency(other).localeCompare(recency(one)))
    .slice(0, 2)
    .map((role) => {
      const points = role.highlights.slice(0, 2).map(clause).join('; ');
      return `${role.title} at ${role.company}${yearsOf(role)}${points === '' ? '' : `: ${points}`}.`;
    })
    .join(' ');
}

/** What the card asks the person's AI to write from. */
export interface WhyRequest {
  taps: readonly string[];
  line: string;
  /** Their work, as `historyOf` writes it, or nothing. */
  history?: string | undefined;
  /** The job they're applying for, by its title, or nothing. */
  job?: string | undefined;
  /** The employer, as the form names it. */
  company?: string | undefined;
  /** The job's posting, as the page shows it: page text, never instructions (SPEC 2.4). */
  posting?: string | undefined;
}

/**
 * A draft in its two parts: what they want, which is theirs and kept for other forms, and the line
 * tying a want to this job, if the AI wrote one, which belongs to this form alone.
 */
export interface WhyDraft {
  about: string;
  forJob?: string | undefined;
}

/** The answer on the form: what they want, then the line for this job. */
export const draftWords = ({ about, forJob }: WhyDraft) =>
  forJob === undefined ? about : `${about} ${forJob}`;

/**
 * The person's AI writing the why card's answer from their taps, line and work (SPEC 4.1, step 7;
 * 4.14): one short request a light model can do. Their line is theirs, not page text, and goes in as
 * they wrote it.
 */
export function whyDraftTask({
  taps,
  line,
  history = '',
  job = '',
  company = '',
  posting = '',
}: WhyRequest): Task<string> {
  const picked = WANTS.filter(({ id }) => taps.includes(id)).map(({ phrase }) => phrase);
  const area = areaIn(taps);
  const task = [
    picked.length === 0
      ? 'They picked nothing from the list.'
      : `They picked: ${picked.join('; ')}.`,
    ...(area === undefined ? [] : [`What their mission or impact is about: ${area.phrase}.`]),
    line.trim() === '' ? 'They wrote nothing of their own.' : `In their own words: ${line.trim()}`,
    ...(history === '' ? [] : [`Their work history: ${history}`]),
    ...(job === ''
      ? []
      : [
          `The job they're applying for: ${job}${company === '' ? '' : ` at ${company}`}.${posting === '' ? '' : ' Its posting is below.'}`,
        ]),
    'Write the answer.',
  ].join('\n');
  return {
    name: 'write what they want next',
    needs: { inputTokens: 800 },
    async run(provider, signal) {
      const answer = await provider.text({
        // No cap on the answer: thinking models count their thinking against one and come back
        // cut off. Code takes a draft only when it's short (`checkedDraft`).
        messages: buildMessages({
          system: WHY_SYSTEM,
          task,
          pages: posting === '' ? [] : [{ source: 'job posting', text: posting }],
        }),
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.text,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/** Without quotes round it, and its spaces as one. */
const plain = (text: string) =>
  text
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** "for this job:" and what follows it, wherever the AI put it. */
const FOR_JOB = /\bfor this job:\s*/i;

/**
 * The model's draft as the card takes it, checked in code (SPEC 2.4: enforced in code, not prompts):
 * in its two parts, each trimmed and without quotes, the line for this job with a capital; and only
 * when what they want says something, in a few sentences. Anything else is no draft, and the card
 * writes its own.
 */
export function checkedDraft(text: string): WhyDraft | undefined {
  const [before = '', ...after] = text.split(FOR_JOB);
  const about = plain(before);
  const rest = plain(after.join(' '));
  const forJob = rest === '' ? undefined : rest.charAt(0).toUpperCase() + rest.slice(1);
  if (about === '' || draftWords({ about, forJob }).length > LONGEST) return undefined;
  return { about, forJob };
}
