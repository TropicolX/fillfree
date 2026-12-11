import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { answerWords, questionOf, type Standing } from '../bank/standing';
import { plain } from '../engine/fit';
import { isTheirsToTell } from '../engine/theirs-to-tell';
import type { Profile } from '../profiles/profile';

/*
 * The closed questions on a run's page that code can't answer (a list, a yes or no, one of a few,
 * boxes to tick), picked by the person's AI from their resume and the answers they saved: one
 * request a page. Code keeps every question only they tell out of it (who they are, their age,
 * their health and the rest fillfree never guesses), and sends nothing they saved about who they
 * are. It takes a pick only where each choice is one the question has, word for
 * word, and only one where one is asked.
 */

/** A closed question on the page, by its field, in the form's words: page text, never orders. */
export interface ClosedAsked {
  id: string;
  question: string;
  choices: readonly string[];
  /** Takes any of its choices, as boxes to tick do; else one. */
  many: boolean;
}

/** The choices picked for a question, by its field, each in the form's own words. */
export interface Picked {
  id: string;
  choices: readonly string[];
}

/** What their AI gave: each question's number and its picks. Plain: code checks them. */
export const ModelPicks = z.object({
  picks: z.array(z.object({ question: z.number(), choices: z.array(z.string()) })),
});
export type ModelPicks = z.infer<typeof ModelPicks>;

/** What a pick goes by: the resume, the answers they saved, and the job applied for. */
export interface PickingFrom {
  profile: Profile;
  saved: readonly Standing[];
  /** The job's title, as the posting gives it. */
  job: string;
  /** Now, so "2019-03 to now" can be counted. */
  now: number;
}

/**
 * The saved answers a pick may go by. Named one by one, so none about who they are goes, nor one
 * of a kind added later until it's named here.
 */
const SENT: ReadonlySet<Standing['topic']> = new Set([
  'work',
  'elsewhere',
  'moving',
  'start',
  'salary',
]);

const SYSTEM = [
  'You answer the closed questions of a job application for the person applying, from their ' +
    'resume and the answers they saved. Each question lists its choices.',
  'Pick a choice only where the resume or a saved answer says it. Where they do not, pick ' +
    'nothing for that question: a guess is not an answer, however likely it seems.',
  'Copy each choice you pick exactly as it is written. A question that takes one choice gets one; ' +
    'one marked "any that apply" may get several.',
  'Never answer a question about gender, being transgender, ethnicity or race, sexual ' +
    'orientation, religion, pronouns, disability, veteran status, age, health or caring, a ' +
    'criminal record, or what they would need at an interview.',
].join('\n');

/** What to do, with the month it is, as the model may not know it. */
const taskFor = (now: number) =>
  `It is ${new Date(now).toISOString().slice(0, 7)} now. For each question in the application ` +
  "above that the resume or the saved answers answer, give the question's number and the " +
  'choices to pick. Leave out every other question.';

/** When a part of the resume was, as it gives it: "2019-03 to now". */
const when = (start: string | null, end: string | null, current = false) =>
  start === null && end === null && !current
    ? ''
    : `, ${start ?? 'unknown'} to ${current ? 'now' : (end ?? 'unknown')}`;

/** Items in a line, or "none". */
const listed = (items: readonly string[]) => (items.length === 0 ? 'none' : items.join(', '));
/** Items a line each, or "none". */
const lined = (items: readonly string[]) =>
  items.length === 0 ? ['- none'] : items.map((item) => `- ${item}`);

/** The resume's facts a closed question can ask about, none of its free text. */
function resumeText({
  experience,
  education,
  skills,
  languages,
  certifications,
  contact,
}: Profile) {
  const { city, region, country } = contact.location;
  const place = [city, region, country].filter((part) => part !== '').join(', ');
  const lines = [
    'Jobs:',
    ...lined(
      experience.map(
        ({ title, company, start, end, current }) =>
          `${title} at ${company}${when(start, end, current)}`,
      ),
    ),
    'Schools:',
    ...lined(
      education.map(
        ({ degree, field, institution, start, end }) =>
          `${[degree, field].filter((part) => part !== '').join(' in ') || 'Studied'} at ` +
          `${institution}${when(start, end)}`,
      ),
    ),
    `Skills: ${listed(skills.map(({ name }) => name))}`,
    `Languages: ${listed(
      languages.map(({ name, proficiency }) =>
        proficiency === '' ? name : `${name} (${proficiency})`,
      ),
    )}`,
    `Certifications: ${listed(certifications.map(({ name }) => name))}`,
    `Lives in: ${place === '' ? 'not given' : place}`,
  ];
  return lines.join('\n');
}

/** A saved answer that says only that they decide each time: "Decide per job". */
const leavesItOpen = (standing: Standing) =>
  (standing.topic === 'salary' && standing.choice === 'per-job') ||
  (standing.topic === 'elsewhere' && standing.choice === 'ask');

/** The answers they saved that a pick may go by, each as its question and their answer. */
const savedText = (saved: readonly Standing[]) =>
  lined(
    saved
      .filter((standing) => SENT.has(standing.topic) && !leavesItOpen(standing))
      .map((standing) => {
        const { question } = questionOf(
          standing.topic,
          standing.topic === 'work' ? standing.country : '',
        );
        return `${question} ${answerWords(standing)}`;
      }),
  ).join('\n');

const askedText = (job: string, asked: readonly ClosedAsked[]) =>
  [
    `The job: ${job}`,
    ...asked.map(({ question, choices, many }, at) =>
      [
        `${String(at + 1)}. ${question} (${many ? 'any that apply' : 'one choice'})`,
        ...choices.map((choice) => `   - ${choice}`),
      ].join('\n'),
    ),
  ].join('\n');

/** The one choice of a question's that some words say, compared as plain words: none if not one. */
function choiceSaying(choices: readonly string[], words: string): string | undefined {
  const saying = choices.filter((choice) => plain(choice) === plain(words));
  return saying.length === 1 ? saying[0] : undefined;
}

/**
 * Their AI's picks that hold: a question asked, once, with every choice one of its own and at
 * least one, and only one where it takes one. Anything else in a pick drops the whole pick.
 */
export function checkedPicks(asked: readonly ClosedAsked[], { picks }: ModelPicks): Picked[] {
  const seen = new Set<number>();
  const kept: Picked[] = [];
  for (const { question, choices } of picks) {
    const one = asked[question - 1];
    if (one === undefined || seen.has(question)) continue;
    seen.add(question);
    const said = choices.map((words) => choiceSaying(one.choices, words));
    if (said.length === 0 || said.some((choice) => choice === undefined)) continue;
    const chosen = [...new Set(said.filter((choice) => choice !== undefined))];
    if (!one.many && chosen.length !== 1) continue;
    kept.push({ id: one.id, choices: chosen });
  }
  return kept;
}

/**
 * The one request for a page's closed questions, those only the person tells left out, or
 * nothing where none is left. Its answer is checked in code (`checkedPicks`).
 */
export function picksTask(
  asked: readonly ClosedAsked[],
  { profile, saved, job, now }: PickingFrom,
): Task<Picked[]> | undefined {
  const sent = asked.filter(({ question, choices }) => !isTheirsToTell(question, choices));
  if (sent.length === 0) return undefined;
  const pages = [
    { source: "the person's resume", text: resumeText(profile) },
    { source: 'the answers the person saved', text: savedText(saved) },
    { source: 'the application', text: askedText(job, sent) },
  ];
  const length = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    name: 'pick closed answers',
    needs: { structured: true, inputTokens: 300 + Math.ceil(length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system: SYSTEM, task: taskFor(now), pages }),
        name: 'closed_answers',
        schema: ModelPicks,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: checkedPicks(sent, answer.value),
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}
