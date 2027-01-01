import { z } from 'zod';
import { buildMessages, type PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { settledOf } from '../bank/disagreements';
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

/** What their AI gives for a paragraph written again: its words. */
export const ModelParagraph = z.object({ words: z.string() });
export type ModelParagraph = z.infer<typeof ModelParagraph>;

/**
 * What a paragraph is from: the opening or the closing; one of the profile's jobs or projects;
 * a story in the bank told at one; or the profile as a whole, where it named nothing sent.
 */
export type From =
  | { part: 'opening' | 'closing' | 'profile' }
  | Item
  | { part: 'story'; entry: string; under: Item };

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

/** What the usage log names a letter's request, and a paragraph's written again. */
export const LETTER_TASK = 'write a cover letter';
export const AGAIN_TASK = 'write a cover letter’s paragraph again';
/** The most a paragraph written again is taken to be: three live ones used 383 to 661. */
export const AGAIN_OUTPUT_TOKENS = 1_200;

/** What every letter request asks of the words: nothing made up, and said as they would. */
export const RULES = [
  'Make nothing up. Say only what their resume and stories state: never a skill, tool, employer, title, qualification, date, number, result or responsibility they don’t state, and never a claim stronger than theirs: if they helped, they helped. Write every figure and name as they do. A job they’ve left is told in the past. Other people are said by who they are, never by name. Say what the company does and what they did in separate sentences.',
  'Write in English, in the first person, with contractions and everyday words, as they’d say it to the person hiring. Where how they write is given, it comes first: match their sentence length, contractions or none, spelling, kind of words and "I" or "we". Never open with "I am writing to", "I’m excited to" or praise for the company. No buzzwords (passionate, leverage, fast-paced, thrive, synergy), no exclamation marks, and few dashes.',
];

const SYSTEM = [
  'You write the paragraphs of a cover letter for a job, in the applicant’s own voice, from their resume and their stories. fillfree adds the date, the employer, the greeting and the sign-off itself: write none of them.',
  'Write three or four short paragraphs, about 250 to 300 words in all. First an opening that names the role and says what draws them to it, in the posting’s own words about the company and nothing from elsewhere. Then one or two paragraphs, each telling one job, project or story alone: what they did there that answers what the posting asks. Last a closing of a sentence or two that says they’d like to talk about the role, and claims nothing new.',
  ...RULES,
  'Each job, project and story starts with a tag in brackets, such as [J1], [P1] or [T1]. Give "paragraphs" in order, each with "from": "opening", "closing", or the tag, without the brackets, of the one job, project or story it tells; and its "words".',
].join(' ');

const AGAIN_SYSTEM = [
  'You write one paragraph of a cover letter for a job again, in the applicant’s own voice, from their resume and their stories. The letter as it is now is given, its paragraphs numbered: the rest of it stays as it is.',
  ...RULES,
  'Each job, project and story starts with a tag in brackets, such as [J1], [P1] or [T1]. Give "words": the new paragraph alone.',
].join(' ');

/** What the request says of letters they changed, where some are given. */
const CHANGES_WORDS =
  'Letters fillfree wrote for them before are given, each as they left it. Write the way their changes show they like it, taking only how they changed each: no words, facts or story from them.';

/** How to spell: as the page on how they write says, where there's one. */
export const spellingWords = (voice: readonly string[]): string =>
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

/** The most characters of the resume a story's request sends: who's telling it, not what it says. */
const MOST_BESIDE_A_STORY = 3_500;

/** The resume in words, with no tags to name its parts by, for a story's request (`telling.ts`). */
export const resumeWords = (profile: Profile): string =>
  resumeOf(profile, MOST_BESIDE_A_STORY).text.replace(/^\[[JP]\d+\] /gm, '');

/** A story's facts they confirmed: one their AI drew out and they haven't isn't theirs yet. */
export const confirmedOf = (entry: BankEntry): string[] =>
  entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => text);

/**
 * The stories a letter may tell, best first, at most `MOST_STORIES`: on the stories shelf for
 * this profile, not kept private, with a fact confirmed, told at one of its jobs or projects.
 * Best is the one whose confirmed facts share most of the posting's words, newest first among
 * those that share as many, after `first` where it's one of them: never a story's own words, nor
 * a fact not confirmed, nor one of two that disagree until it's settled (SPEC 4.14).
 */
export function storiesFor(
  profile: Profile,
  entries: readonly BankEntry[],
  posting: string,
  first?: string,
): { entry: BankEntry; under: Item; placed: string }[] {
  const told = settledOf(entries).flatMap((entry) => {
    const { where } = entry;
    if (entry.shelf !== 'stories' || entry.private || where === null) return [];
    if (entry.profileId !== null && entry.profileId !== profile.id) return [];
    const facts = confirmedOf(entry);
    const under = placeOf(profile, where);
    if (facts.length === 0 || under === undefined) return [];
    return [{ entry, under, fit: sharedWords(posting, facts.join('\n')) }];
  });
  // The story a paragraph written again tells goes first, while it can still be sent.
  const kept = (one: (typeof told)[number]) => (one.entry.id === first ? 1 : 0);
  return told
    .sort(
      (one, other) =>
        kept(other) - kept(one) ||
        other.fit - one.fit ||
        other.entry.createdAt - one.entry.createdAt,
    )
    .slice(0, MOST_STORIES)
    .map(({ entry, under }) => ({ entry, under: under.item, placed: under.tag }));
}

/**
 * How the request says what's theirs: the other people in their stories and letters, past and
 * as it is now (`now`), said by who they are, never by name (SPEC 4.14), and their sums of money
 * by how big they are, unless a story keeps them as told.
 */
function sayingOf(
  of: LetterOf,
  stories: readonly BankEntry[],
  letters: readonly Changed[],
  now: readonly string[],
) {
  const changes = [...letters.flatMap(({ drafted, filled }) => [drafted, filled]), ...now];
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

/** Some text as a page of the request, where it has words. */
const page = (source: string, text: string): PageText[] => (text === '' ? [] : [{ source, text }]);

/** What a letter's requests send, and what their answers may name. */
interface Matter {
  pages: PageText[];
  voice: string[];
  changes: readonly Changed[];
  sent: Sent;
  theirs: (text: string) => string;
}

/**
 * What a letter's requests send of the job and the person, in order, and what was sent; with
 * `first`, that story among the two. None where there's nothing of theirs to write from: no job
 * or project, and no story. `now` is the letter as it is, whose people are said by role too.
 */
function matterOf(of: LetterOf, first?: string, now: readonly string[] = []): Matter | undefined {
  const posting = postingText(of.parts).slice(0, MOST_TEXT);
  const resume = resumeOf(of.profile);
  const stories = storiesFor(of.profile, of.entries, posting, first);
  const tags = new Map<string, Tagged>(resume.tags);
  if (tags.size === 0 && stories.length === 0) return undefined;
  // Their two latest letters at most, as an answer's request sends their two latest drafts.
  const changes = (of.changes ?? []).slice(0, EXAMPLES);
  const saying = sayingOf(
    of,
    stories.map(({ entry }) => entry),
    changes,
    now,
  );
  stories.forEach(({ entry, under }, at) =>
    tags.set(`T${String(at + 1)}`, { part: 'story', entry, under }),
  );
  const hooks = postingHooks(of.parts, of.job.company).map(({ words }) => words);
  const voice = (of.voice ?? []).map(saying.theirs);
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
  return {
    pages,
    voice,
    changes,
    sent: { posting, tags, theirs: [resume.text, told].join('\n') },
    theirs: saying.theirs,
  };
}

/** What a request asks, in fillfree's words, ending with `last`. */
const taskWords = ({ pages, voice, changes }: Matter, last: string): string =>
  [
    spellingWords(voice),
    changes.length === 0 ? undefined : CHANGES_WORDS,
    pages.some(({ text }) => hasGeneralSums(text)) ? SUMS_WORDS : undefined,
    last,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

/** A request for a strong AI that answers in a set shape. */
export function structured<T>(
  name: string,
  output: string,
  schema: z.ZodType<T>,
  messages: { system: string; task: string; pages: readonly PageText[] },
): Task<T> {
  return {
    name,
    needs: { strong: true, structured: true, inputTokens: inputTokens(messages.pages) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ ...messages, pages: [...messages.pages] }),
        name: output,
        schema,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/**
 * The request a letter sends their AI, and what was sent in it, for what its answer may name:
 * the same whether it's offered or asked, so what asking costs is said of what's sent. None
 * where there's nothing of theirs to write from.
 */
export function letterRequest(of: LetterOf): { task: Task<ModelLetter>; sent: Sent } | undefined {
  const matter = matterOf(of);
  if (matter === undefined) return undefined;
  const task = taskWords(matter, 'Write the paragraphs of their cover letter for the job above.');
  return {
    task: structured(LETTER_TASK, 'cover_letter', ModelLetter, {
      system: SYSTEM,
      task,
      pages: matter.pages,
    }),
    sent: matter.sent,
  };
}

/** The tag a paragraph's job, project or story was sent under, where it was. */
function tagOf(from: From, tags: ReadonlyMap<string, Tagged>): string | undefined {
  for (const [tag, tagged] of tags) {
    if (from.part === 'story' && tagged.part === 'story' && tagged.entry.id === from.entry) {
      return tag;
    }
    if ((from.part === 'job' || from.part === 'project') && tagged.part === from.part) {
      if (tagged.id === from.id) return tag;
    }
  }
  return undefined;
}

/** What a paragraph written again is asked to be, by what it's from. */
function againWords(n: number, from: From, tag: string | undefined): string {
  const which = `Write paragraph ${String(n)} again`;
  if (from.part === 'opening') {
    return `${which}: the opening, naming the role and what draws them to it, in the posting’s own words about the company.`;
  }
  if (from.part === 'closing') {
    return `${which}: the closing, a sentence or two that says they’d like to talk about the role, and claims nothing new.`;
  }
  return tag === undefined
    ? `${which}, from their resume and stories.`
    : `${which}, telling [${tag}] alone.`;
}

/**
 * The request that writes one paragraph of a letter again (`at`, from `from`), with the letter as
 * it is now (`letter`, as they may have changed it), and what was sent; and what the new paragraph
 * is from. A story that can't be sent now, made private or deleted, isn't written from: the
 * paragraph is then from the profile as a whole. None where there's nothing to write from.
 */
export function againRequest(
  of: LetterOf,
  letter: readonly string[],
  at: number,
  from: From,
): { task: Task<ModelParagraph>; sent: Sent; from: From } | undefined {
  const matter = matterOf(of, from.part === 'story' ? from.entry : undefined, letter);
  if (matter === undefined || letter[at] === undefined) return undefined;
  const tag = tagOf(from, matter.sent.tags);
  const lost =
    (from.part === 'story' || from.part === 'job' || from.part === 'project') && tag === undefined;
  // A story is told under the job it's at now, which may not be the one it was under.
  const tagged = tag === undefined ? undefined : matter.sent.tags.get(tag);
  const writing: From = lost
    ? { part: 'profile' }
    : tagged?.part === 'story'
      ? { part: 'story', entry: tagged.entry.id, under: tagged.under }
      : from;
  const numbered = letter.map((words, n) => `${String(n + 1)}. ${matter.theirs(words)}`);
  const task = taskWords(
    matter,
    [
      againWords(at + 1, writing, tag),
      'Say it another way than it says now, about as long, and leave to the rest of the letter what it says.',
    ].join(' '),
  );
  return {
    task: structured(AGAIN_TASK, 'paragraph', ModelParagraph, {
      system: AGAIN_SYSTEM,
      task,
      pages: [...matter.pages, ...page('the letter as it is now', numbered.join('\n\n'))],
    }),
    sent: matter.sent,
    from: writing,
  };
}
