import { z } from 'zod';
import { buildMessages, type PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { BankEntry } from '../bank/entry';
import type { PostingPart } from '../boards/description';
import { joined, span } from '../jobs/fit/profile-text';
import type { Profile } from '../profiles/profile';
import { sharedWords } from '../questions/best-fit';
import { MOST_TEXT, postingText } from '../research/ai-hooks';
import { postingHooks } from '../research/hooks';
import type { Item } from '../tailoring/changes';
import { fitted, placeOf, type ToSend } from '../tailoring/tailor';
import type { Known } from '../tailoring/truth';
import { EXAMPLES } from '../writing/draft-change';
import { hasGeneralSums, madeGeneral, SUMS_WORDS } from '../writing/figures';
import { keptIn, namedOn, peopleIn, saidByRole } from '../writing/people';
import type { Changed } from '../writing/write';
import type { LetterJob } from './frame';

/*
 * The one request that writes a cover letter's paragraphs (SPEC 4.6, 2.4 and 4.14): the posting,
 * the resume by job and project, up to two stories that fit the posting best by their confirmed
 * facts, how they write and their last two letters as they left them. Each paragraph that comes
 * back names the job, project or story it tells, so code can hold it to what's true there.
 */

/** What their AI gives: the paragraphs in order, each with what it's from. Code holds it. */
export const ModelLetter = z.object({
  paragraphs: z.array(z.object({ from: z.string(), words: z.string() })),
});
export type ModelLetter = z.infer<typeof ModelLetter>;

/** What a letter is written from: the job, its posting, the profile and all that's known. */
export interface LetterOf extends Known {
  job: LetterJob;
  parts: readonly PostingPart[];
  /** How they write, in plain words (`voiceLines`), where their writing says. */
  voice?: readonly string[];
  /** Their last two letters, each as fillfree wrote it and as they left it, newest first. */
  changes?: readonly Changed[];
}

/** What a tag names: one of the profile's jobs or projects, or a story told at one. */
export type Tagged = Item | { part: 'story'; entry: BankEntry; under: Item };

/** What a request sent that its answer may name: the posting, and what each tag names. */
export interface Sent {
  posting: string;
  tags: ReadonlyMap<string, Tagged>;
  /** Their resume and stories as sent, whose words are theirs: a buzzword there is theirs. */
  theirs: string;
}

/** The most stories sent: a letter tells one or two. */
const MOST_STORIES = 2;
/** The most characters of the resume sent: a job or project that would be cut isn't sent. */
const MOST_RESUME = 12_000;
/**
 * The tokens a request takes besides what's sent of the posting and the person: its instructions,
 * the rule for page text and the answer's shape, taken high as a tailoring's are.
 */
const OVERHEAD_TOKENS = 1_200;
/** The most a letter's answer is taken to be, in tokens, its thinking with it. */
export const LETTER_OUTPUT_TOKENS = 2_000;

const SYSTEM = [
  'You write the paragraphs of a cover letter for a job, in the applicant’s own voice, from their resume and their stories. fillfree adds the date, the employer, the greeting and the sign-off itself: write none of them.',
  'Write three or four short paragraphs, about 250 to 300 words in all. First an opening that names the role and says what draws them to it, in the posting’s own words about the company and nothing from elsewhere. Then one or two paragraphs, each telling one job, project or story alone: what they did there that answers what the posting asks. Last a closing of a sentence or two that says they’d like to talk about the role, and claims nothing new.',
  'Make nothing up. Say only what their resume and stories state: never a skill, tool, employer, title, qualification, date, number, result or responsibility they don’t state, and never a claim stronger than theirs: if they helped, they helped. Write every figure and name as they do. A job they’ve left is told in the past. Other people are said by who they are, never by name. Say what the company does and what they did in separate sentences.',
  'Write in English, in the first person, with contractions and everyday words, as they’d say it to the person hiring. Where how they write is given, it comes first: match their sentence length, contractions or none, spelling, kind of words and "I" or "we". Never open with "I am writing to", "I’m excited to" or praise for the company. No buzzwords (passionate, leverage, fast-paced, thrive, synergy), no exclamation marks, and few dashes.',
  'Each job, project and story starts with a tag in brackets, such as [J1], [P1] or [T1]. Give "paragraphs" in order, each with "from": "opening", "closing", or the tag, without the brackets, of the one job, project or story it tells; and its "words".',
].join(' ');

/** What the request says of letters they changed, where some are given. */
const CHANGES_WORDS =
  'Letters fillfree wrote for them before are given, each as they left it. Write the way their changes show they like it, taking only how they changed each: no words, facts or story from them.';

/** How to spell: as the page on how they write says, where there's one. */
const spellingWords = (voice: readonly string[]): string =>
  voice.length === 0
    ? 'Spell as they do.'
    : 'Spell as how they write says, or where it doesn’t say, as they do.';

/** A job's or project's heading line: its title and where, and when. */
const headingOf = (tag: string, parts: readonly (string | undefined)[]) =>
  `[${tag}] ${joined(parts, ', ')}`;

/**
 * The resume as a letter's request sends it, up to `most` characters: the headline and summary,
 * then each job and project whole after its tag with its lines, then schooling, skills and
 * certifications as they are. A job or project that would be cut isn't sent, nor any after it.
 */
export function resumeOf(profile: Profile, most = MOST_RESUME) {
  const plain = (text: string): ToSend<Item> => ({ text });
  const item = (tag: string, at: Item, lines: readonly string[]): ToSend<Item> => ({
    text: lines.filter((line) => line.trim() !== '').join('\n'),
    tagged: [tag, at],
  });
  const lines = [
    plain(profile.headline),
    plain(profile.summary),
    ...profile.experience.map((job, n) => {
      const tag = `J${String(n + 1)}`;
      const when = span(job.start, job.end, job.current);
      return item(tag, { part: 'job', id: job.id }, [
        headingOf(tag, [job.title, job.company, job.location, when]),
        job.summary,
        ...job.highlights,
      ]);
    }),
    ...profile.projects.map((project, n) => {
      const tag = `P${String(n + 1)}`;
      return item(tag, { part: 'project', id: project.id }, [
        headingOf(tag, [project.name, span(project.start, project.end)]),
        project.summary,
        ...project.highlights,
      ]);
    }),
    ...profile.education.map((school) =>
      plain(
        joined(
          [school.degree, school.field, school.institution, span(school.start, school.end)],
          ', ',
        ),
      ),
    ),
    plain(
      profile.skills.length === 0
        ? ''
        : `Skills: ${profile.skills.map(({ name }) => name).join(', ')}`,
    ),
    ...profile.certifications.map(({ name, issuer }) => plain(joined([name, issuer], ', '))),
  ];
  return fitted(lines, most);
}

/** A story's facts they confirmed: one their AI drew out and they haven't isn't theirs yet. */
const confirmedOf = (entry: BankEntry): string[] =>
  entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => text);

/**
 * The stories a letter may tell, best first, at most `MOST_STORIES`: on the stories shelf for
 * this profile, not kept private, with a fact confirmed, told at one of its jobs or projects.
 * Best is the one whose confirmed facts share most of the posting's words, newest first among
 * those that share as many: never a story's own words, nor a fact not confirmed (SPEC 4.14).
 */
export function storiesFor(
  profile: Profile,
  entries: readonly BankEntry[],
  posting: string,
): { entry: BankEntry; under: Item; placed: string }[] {
  const told = entries.flatMap((entry) => {
    const { where } = entry;
    if (entry.shelf !== 'stories' || entry.private || where === null) return [];
    if (entry.profileId !== null && entry.profileId !== profile.id) return [];
    const facts = confirmedOf(entry);
    const under = placeOf(profile, where);
    if (facts.length === 0 || under === undefined) return [];
    return [{ entry, under, fit: sharedWords(posting, facts.join('\n')) }];
  });
  return told
    .sort((one, other) => other.fit - one.fit || other.entry.createdAt - one.entry.createdAt)
    .slice(0, MOST_STORIES)
    .map(({ entry, under }) => ({ entry, under: under.item, placed: under.tag }));
}

/**
 * How the request says what's theirs: the other people in their stories and letters said by who
 * they are, never by name (SPEC 4.14), and their sums of money by how big they are, unless a
 * story keeps them as told.
 */
function sayingOf(of: LetterOf, stories: readonly BankEntry[], letters: readonly Changed[]) {
  const changes = letters.flatMap(({ drafted, filled }) => [drafted, filled]);
  const known = [...namedOn(of.profile), of.job.company].filter((name) => name.trim() !== '');
  const told = stories.flatMap(({ people }) => people);
  const people = peopleIn([...stories.flatMap(confirmedOf), ...changes], known, told);
  const leave = [...known, ...keptIn(told)];
  return {
    fact: (entry: BankEntry, text: string) =>
      saidByRole(entry.exactFigures ? text : madeGeneral(text), people, leave),
    theirs: (text: string) => saidByRole(madeGeneral(text), people, leave),
  };
}

/** The tokens a letter's request sends, taken high, as a tailoring's are. */
const inputTokens = (pages: readonly PageText[]): number =>
  OVERHEAD_TOKENS + Math.ceil(pages.reduce((sum, { text }) => sum + text.length, 0) / 2.5);

/**
 * The request a letter sends their AI, and what was sent in it, for what its answer may name:
 * the same whether it's offered or asked, so what asking costs is said of what's sent. None
 * where there's nothing of theirs to write from: no job or project, and no story.
 */
export function letterRequest(of: LetterOf): { task: Task<ModelLetter>; sent: Sent } | undefined {
  const posting = postingText(of.parts).slice(0, MOST_TEXT);
  const resume = resumeOf(of.profile);
  const stories = storiesFor(of.profile, of.entries, posting);
  const tags = new Map<string, Tagged>(resume.tags);
  if (tags.size === 0 && stories.length === 0) return undefined;
  // Their two latest letters at most, as an answer's request sends their two latest drafts.
  const changes = (of.changes ?? []).slice(0, EXAMPLES);
  const saying = sayingOf(
    of,
    stories.map(({ entry }) => entry),
    changes,
  );
  stories.forEach(({ entry, under }, at) =>
    tags.set(`T${String(at + 1)}`, { part: 'story', entry, under }),
  );
  const hooks = postingHooks(of.parts, of.job.company).map(({ words }) => words);
  const voice = (of.voice ?? []).map(saying.theirs);
  const page = (source: string, text: string): PageText[] =>
    text === '' ? [] : [{ source, text }];
  const told = stories
    .map(({ entry, placed }, at) => {
      const facts = confirmedOf(entry).map((fact) => saying.fact(entry, fact));
      const where = entry.where?.name ?? '';
      return `[T${String(at + 1)}] At ${where} (${placed}): ${facts.join('; ')}`;
    })
    .join('\n');
  const pages: PageText[] = [
    ...page('the job', joined([of.job.title, of.job.company, of.job.place], ', ')),
    ...page('job posting', posting),
    ...page('what the posting says of the company', hooks.join('\n')),
    ...page('the person’s resume', resume.text),
    ...page('the person’s stories', told),
    ...page('how they write, from their own writing and their choices', voice.join('\n')),
    ...changes.flatMap(({ drafted, filled }, at) => [
      ...page(`letter ${String(at + 1)}, as fillfree wrote it`, saying.theirs(drafted)),
      ...page(`letter ${String(at + 1)}, as they left it`, saying.theirs(filled)),
    ]),
  ];
  const task = [
    spellingWords(voice),
    changes.length === 0 ? undefined : CHANGES_WORDS,
    pages.some(({ text }) => hasGeneralSums(text)) ? SUMS_WORDS : undefined,
    'Write the paragraphs of their cover letter for the job above.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  return {
    task: {
      name: 'write a cover letter',
      needs: { strong: true, structured: true, inputTokens: inputTokens(pages) },
      async run(provider, signal) {
        const answer = await provider.structured({
          messages: buildMessages({ system: SYSTEM, task, pages }),
          name: 'cover_letter',
          schema: ModelLetter,
          ...(signal === undefined ? {} : { signal }),
        });
        return {
          value: answer.value,
          model: answer.model,
          ...(answer.usage ? { usage: answer.usage } : {}),
        };
      },
    },
    sent: { posting, tags, theirs: [resume.text, told].join('\n') },
  };
}
