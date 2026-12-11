import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { Profile } from '../profiles/profile';

/*
 * Which of the jobs on a person's resume were the same kind of work as the job they're applying
 * for, said by their AI, for a years question about the kind of role. Code adds up those jobs'
 * dates (`monthsWith`), so the AI never counts: it isn't sent a date. Code takes only numbers the
 * resume has.
 */

/** What their AI gave: the numbers of the jobs that were that kind of work. Plain: code checks them. */
export const ModelJobs = z.object({ jobs: z.array(z.number()) });
export type ModelJobs = z.infer<typeof ModelJobs>;

/** What it goes by: the resume, and the job applied for. */
export interface JobsLikeFrom {
  profile: Profile;
  /** The job's title, as the posting gives it. */
  job: string;
  /** The company hiring, where it's known: a title alone ("Associate") may say little. */
  company?: string;
}

/** The most of a job's own words sent: its summary's characters, its highlights and theirs. */
const SUMMARY_MOST = 600;
const HIGHLIGHTS_MOST = 8;
const HIGHLIGHT_MOST = 300;

const SYSTEM = [
  "You say which jobs on a person's resume were the same kind of work as the job they are " +
    'applying for.',
  'A job counts where its title and what they did there show the same kind of work, at any ' +
    'level and any company. A job that only touched that work does not count.',
  'Where the resume does not show it, leave the job out: a guess is not an answer.',
].join('\n');

const TASK =
  'Give the numbers of the jobs on the resume above that were the same kind of work as the job ' +
  'applied for. Leave out every other job.';

/** The resume's jobs, numbered, each with its title, company and their words, never its dates. */
const jobsText = (experience: Profile['experience']) =>
  experience
    .map(({ title, company, summary, highlights }, at) =>
      [
        `${String(at + 1)}. ${title} at ${company}`,
        ...(summary === '' ? [] : [`   ${summary.slice(0, SUMMARY_MOST)}`]),
        ...highlights
          .slice(0, HIGHLIGHTS_MOST)
          .map((highlight) => `   - ${highlight.slice(0, HIGHLIGHT_MOST)}`),
      ].join('\n'),
    )
    .join('\n');

/** The ids of the jobs their AI named, each once, of those the resume has. */
export function checkedJobs(experience: Profile['experience'], { jobs }: ModelJobs): string[] {
  // A number the resume hasn't, whole or not, names no job.
  const named = jobs.map((number) => experience[number - 1]?.id);
  return [...new Set(named.filter((id) => id !== undefined))];
}

/**
 * The request for the resume's jobs like the role applied for, or nothing where the resume has
 * none. Its answer is checked in code (`checkedJobs`).
 */
export function jobsLikeTask({
  profile,
  job,
  company = '',
}: JobsLikeFrom): Task<string[]> | undefined {
  const { experience } = profile;
  if (experience.length === 0) return undefined;
  const pages = [
    { source: "the person's resume", text: `Jobs:\n${jobsText(experience)}` },
    { source: 'the application', text: `The job: ${job}${company === '' ? '' : ` at ${company}`}` },
  ];
  const length = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    name: 'name jobs like the role',
    needs: { structured: true, inputTokens: 300 + Math.ceil(length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system: SYSTEM, task: TASK, pages }),
        name: 'jobs_like_the_role',
        schema: ModelJobs,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: checkedJobs(experience, answer.value),
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}
