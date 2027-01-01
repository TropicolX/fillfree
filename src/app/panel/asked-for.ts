import type { UsageApplication } from '../../ai/usage-log';
import { jobOfTitle } from '../../companies/job-named';
import { profileText } from '../../jobs/fit/profile-text';
import type { Profile } from '../../profiles/profile';
import type { SuggestFrom } from '../../questions/choices/suggested';
import type { SortFor } from '../../questions/sort';
import { postingText } from '../../research/ai-hooks';
import type { JobReads } from '../job-reads';

/**
 * What a question is read with (SPEC 4.14's sort): the job the application is for, by its page's
 * title, and its company; the job's posting, from its board; and the person's resume as text, with
 * no contact details, its skills first so a long one never has them cut. Each is left out where it
 * can't be read, and none waits on another's failing.
 */
export const askedForIn =
  ({
    postingFor,
    companyAt,
    inUse,
    now = () => new Date(),
  }: {
    postingFor: JobReads['postingFor'];
    companyAt: JobReads['companyAt'];
    /** The profile in use. */
    inUse: () => Promise<Profile | undefined>;
    now?: () => Date;
  }) =>
  async (application: UsageApplication | undefined): Promise<SortFor> => {
    const unread = () => undefined;
    const [posting, company, profile] = await Promise.all([
      application === undefined ? undefined : postingFor(application.address).catch(unread),
      application === undefined
        ? undefined
        : companyAt(application.address, application.title).catch(unread),
      inUse().catch(unread),
    ]);
    const named =
      application === undefined ? undefined : jobOfTitle(application.title, application.address);
    return {
      job: named?.title,
      company: company?.name ?? named?.company,
      posting: posting === undefined ? undefined : postingText(posting.parts),
      resume: profile === undefined ? undefined : resumeOf(profile, now()),
    };
  };

function resumeOf(profile: Profile, now: Date): string {
  const skills = profile.skills.map(({ name }) => name).join(', ');
  const text = profileText(profile, now);
  return skills === '' ? text : `Skills: ${skills}\n${text}`;
}

/**
 * What the choices to tell a story with are suggested from (SPEC 4.14), for a question, where the
 * story is taken to be: none with no resume, as they'd be anybody's.
 */
export function suggestFrom(
  question: string,
  where: string | undefined,
  { job = '', company = '', posting = '', resume = '' }: SortFor,
): SuggestFrom | undefined {
  if (resume.trim() === '') return undefined;
  return { question, where, resume, job: { title: job, company, posting } };
}
