import { z } from 'zod';
import { compared, flat, foundIn } from '../ai/backed';
import { findPlantedInstructions, type PlantedInstruction } from '../ai/planted-instructions';
import { buildMessages, type PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { settledOf } from '../bank/disagreements';
import type { BankEntry, Where } from '../bank/entry';
import type { PostingPart } from '../boards/description';
import { asksOf, type Term } from '../jobs/fit/asks';
import { joined, span } from '../jobs/fit/profile-text';
import {
  LONGEST_ITEM_SUMMARY,
  LONGEST_LINE,
  LONGEST_SUMMARY,
  type Profile,
} from '../profiles/profile';
import { MOST_TEXT, postingText } from '../research/ai-hooks';
import { type Change, type Item, type LineAt, orderFor } from './changes';
import { flagsOf } from './traced';
import { type Known, truthAt } from './truth';

/*
 * Tailoring a resume to a job (SPEC 4.5, 2.4 and 4.14). Code orders it by the posting's terms,
 * with or without an AI. With one, one request asks it to say up to eight lines and the summary
 * closer to the posting's words, and to make up to two lines from stories in the bank; code
 * keeps only what names a line or a story it was sent and answers a passage of the posting word
 * for word, and flags whatever in it isn't true where it sits (`flagsOf`).
 */

/** What their AI gives. Plain, as strict structured outputs want: code holds it. */
export const ModelTailoring = z.object({
  lines: z.array(z.object({ line: z.string(), words: z.string(), answers: z.string() })),
  stories: z.array(z.object({ story: z.string(), words: z.string(), answers: z.string() })),
});
export type ModelTailoring = z.infer<typeof ModelTailoring>;

/** The most lines said in other words, the summary aside, and the most lines from stories. */
const MOST_LINES = 8;
const MOST_STORIES = 2;
/** The most lines of the posting written for an AI that are shown, as the closer read shows. */
export const MOST_PLANTED = 3;
/** The most characters of the resume and of the stories sent: longer is cut there. */
const MOST_RESUME = 12_000;
const MOST_STORIES_TEXT = 4_000;
/**
 * The tokens a request takes besides the posting, the resume and the stories: its instructions,
 * the rule for page text and the answer's shape. A real request on Claude Opus 5.5 came to 1,695
 * tokens in all where this made it 1,733, so it's taken higher.
 */
const OVERHEAD_TOKENS = 1_200;
/**
 * The most a tailoring's answer is taken to be, in tokens, its thinking with it: a real one on
 * Claude Opus 5.5, five lines and a story, used 1,137.
 */
export const TAILOR_OUTPUT_TOKENS = 2_500;

const SYSTEM =
  'You tailor a person’s resume to a job posting, and add nothing to it. You may only say a ' +
  'line again in words closer to the posting’s, or lead with the part of it this job cares ' +
  'about most. Never add a skill, tool, employer, title, qualification, date, number, result ' +
  'or responsibility the line doesn’t already state, and never make a claim stronger than it ' +
  'makes: if they helped, they helped. Write every figure and name as the line writes it. A ' +
  'job’s line may use only what that job’s own lines say. Keep each line about as long as it ' +
  'was, in the same tense, with no “I”. Each line in the resume that may be changed starts with ' +
  'a tag in brackets, such as [S] or [J1.2]. Give "lines": up to eight lines worth changing for ' +
  'this job, the summary among them where it has one, each with its tag without the brackets, ' +
  'the new words, and the passage of the posting it answers, copied exactly as written, a ' +
  'sentence or part of one. Leave out a line already right for the job. Give "stories": up to ' +
  'two new lines, each from one story’s facts, said as a resume line for the job or project it ' +
  'happened at and using only those facts, each with the story’s tag and the passage of the ' +
  'posting it answers; none where no story fits the posting.';
const TASK = 'Tailor the resume above to the job in the posting above.';

/** A line their AI may say again: where it is, and its words. */
interface Was {
  at: LineAt;
  was: string;
}
/** The lines their AI may say again, by their tags. */
type Tagged = Map<string, Was>;
/** A story their AI may make a line of, by its tag: the entry, and where its line goes. */
type Stories = Map<string, { entry: BankEntry; under: Item }>;

/** A line to send, and what its tag names where it has one. */
export interface ToSend<T> {
  text: string;
  tagged?: readonly [string, T];
}

/**
 * The lines that fit in `most` characters whole, in order, and what the tags among them name. A
 * line that would be cut isn't sent, nor any after it, so their AI is never asked about a line
 * it saw only part of.
 */
export function fitted<T>(lines: readonly ToSend<T>[], most: number) {
  const tags = new Map<string, T>();
  const sent: string[] = [];
  let used = 0;
  for (const { text, tagged } of lines) {
    if (text.trim() === '') continue;
    used += text.length + (sent.length === 0 ? 0 : 1);
    if (used > most) break;
    sent.push(text);
    if (tagged !== undefined) tags.set(...tagged);
  }
  return { text: sent.join('\n'), tags };
}

/**
 * The resume as a tailoring sends it, up to `most` characters in whole lines: each line that may
 * change after its tag, the rest (titles, employers, dates, schooling, skills) as they are, for
 * what they say about the lines.
 */
export function resumeText(profile: Profile, most = MOST_RESUME): { text: string; tagged: Tagged } {
  const plain = (text: string): ToSend<Was> => ({ text });
  // A line with no words isn't sent, so there's nothing for its tag to name.
  const tag = (name: string, at: LineAt, was: string): ToSend<Was> =>
    was.trim() === '' ? plain('') : { text: `[${name}] ${was}`, tagged: [name, { at, was }] };
  const lines = [
    plain(profile.headline),
    tag('S', { part: 'summary' }, profile.summary),
    ...profile.experience.flatMap((job, n) => {
      const name = `J${String(n + 1)}`;
      const item: Item = { part: 'job', id: job.id };
      return [
        plain(`Job ${String(n + 1)}: ${joined([job.title, job.company, job.location], ', ')}`),
        plain(span(job.start, job.end, job.current) ?? ''),
        tag(`${name}.S`, { ...item, line: 'summary' }, job.summary),
        ...job.highlights.map((line, at) =>
          tag(`${name}.${String(at + 1)}`, { ...item, line: at }, line),
        ),
      ];
    }),
    ...profile.projects.flatMap((project, n) => {
      const name = `P${String(n + 1)}`;
      const item: Item = { part: 'project', id: project.id };
      return [
        plain(`Project ${String(n + 1)}: ${project.name}`),
        plain(span(project.start, project.end) ?? ''),
        tag(`${name}.S`, { ...item, line: 'summary' }, project.summary),
        ...project.highlights.map((line, at) =>
          tag(`${name}.${String(at + 1)}`, { ...item, line: at }, line),
        ),
      ];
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
  const { text, tags } = fitted(lines, most);
  return { text, tagged: tags };
}

/** Whether two names are one: case, spacing, curly quotes and dashes aside. */
const same = (a: string, b: string) => compared(flat(a)) === compared(flat(b));

/** The job (the first by that employer) or project a story happened at, and its tag. */
export function placeOf(profile: Profile, where: Where): { item: Item; tag: string } | undefined {
  if (where.kind === 'job') {
    const at = profile.experience.findIndex(({ company }) => same(company, where.name));
    const job = profile.experience[at];
    return job === undefined
      ? undefined
      : { item: { part: 'job', id: job.id }, tag: `J${String(at + 1)}` };
  }
  if (where.kind !== 'project') return undefined;
  const at = profile.projects.findIndex(({ name }) => same(name, where.name));
  const project = profile.projects[at];
  return project === undefined
    ? undefined
    : { item: { part: 'project', id: project.id }, tag: `P${String(at + 1)}` };
}

/**
 * The stories a tailoring may make a line of, each after its tag with where it happened and its
 * confirmed facts, up to `most` characters in whole lines: those on the stories shelf for this
 * profile, not kept private, with a fact confirmed, that happened at one of its jobs (the first by
 * that employer) or projects. Never a story's own words, nor a fact not confirmed, nor one of two
 * that disagree until it's settled (SPEC 4.14).
 */
export function storiesText(
  profile: Profile,
  entries: readonly BankEntry[],
  most = MOST_STORIES_TEXT,
): { text: string; stories: Stories } {
  let named = 0;
  const lines = settledOf(entries).flatMap((entry): ToSend<{ entry: BankEntry; under: Item }>[] => {
    const facts = entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => text);
    const { where } = entry;
    if (entry.shelf !== 'stories' || entry.private || facts.length === 0 || where === null) {
      return [];
    }
    if (entry.profileId !== null && entry.profileId !== profile.id) return [];
    const under = placeOf(profile, where);
    if (under === undefined) return [];
    named += 1;
    const name = `T${String(named)}`;
    return [
      {
        text: `[${name}] At ${where.name} (${under.tag}): ${facts.join('; ')}`,
        tagged: [name, { entry, under: under.item }],
      },
    ];
  });
  const { text, tags } = fitted(lines, most);
  return { text, stories: tags };
}

/** The tokens a tailoring sends, taken high, as a closer read's are. */
export const tailorInputTokens = (...texts: readonly string[]): number =>
  OVERHEAD_TOKENS + Math.ceil(texts.reduce((sum, text) => sum + text.length, 0) / 2.5);

/** The one request for a tailoring, the posting, the resume and the stories each in a block. */
export function tailorTask(posting: string, resume: string, stories: string): Task<ModelTailoring> {
  const pages: PageText[] = [
    { source: 'job posting', text: posting },
    { source: 'the person’s resume', text: resume },
    ...(stories === '' ? [] : [{ source: 'the person’s stories', text: stories }]),
  ];
  return {
    name: 'tailor a resume',
    needs: {
      strong: true,
      structured: true,
      inputTokens: tailorInputTokens(posting, resume, stories),
    },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system: SYSTEM, task: TASK, pages }),
        name: 'tailored_resume',
        schema: ModelTailoring,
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

/** What a tailoring is of: a job's posting, the profile tailored, and all that's known. */
export interface TailorOf extends Known {
  job: { title: string; company: string; place: string };
  parts: readonly PostingPart[];
}

/** A tailoring: its changes, code's first, and any line of the posting written for an AI. */
export interface Tailoring {
  changes: Change[];
  planted: PlantedInstruction[];
}

/**
 * What of their AI's answer fillfree keeps: a line or story it was sent, each once, in new words
 * no longer than the profile holds where they go, that answer a passage of the posting word for
 * word (kept as the posting has it), up to the most of each; each with what the traceability
 * check finds in it where it sits.
 */
/** The longest a line may be where it goes: as long as the profile holds there. */
const longestAt = (at: LineAt): number => {
  if (at.part === 'summary') return LONGEST_SUMMARY;
  return at.line === 'summary' ? LONGEST_ITEM_SUMMARY : LONGEST_LINE;
};

export function checkedTailoring(
  found: ModelTailoring,
  sent: { posting: string; tagged: Tagged; stories: Stories },
  known: Known,
  terms: readonly Term[],
): Change[] {
  const seen = new Set<string>();
  const fresh = (tag: string, words: string, answers: string) => {
    const said = flat(words);
    const passage = foundIn(answers, sent.posting);
    if (said === '' || passage === undefined || seen.has(tag)) return undefined;
    seen.add(tag);
    return { said, passage };
  };
  const rewrites = found.lines.flatMap(({ line, words, answers }): Change[] => {
    const tag = line.replace(/^\[|\]$/g, '').trim();
    const sentLine = sent.tagged.get(tag);
    const kept = sentLine === undefined ? undefined : fresh(tag, words, answers);
    if (sentLine === undefined || kept === undefined || same(kept.said, sentLine.was)) return [];
    if (kept.said.length > longestAt(sentLine.at)) return [];
    const { at } = sentLine;
    const place = at.part === 'summary' ? at : { part: at.part, id: at.id };
    return [
      {
        kind: 'rewrite',
        at,
        words: kept.said,
        answers: kept.passage,
        flags: flagsOf(kept.said, truthAt(place, known), terms),
      },
    ];
  });
  const summary = rewrites.filter(
    (change) => change.kind === 'rewrite' && change.at.part === 'summary',
  );
  const others = rewrites.filter((change) => !summary.includes(change)).slice(0, MOST_LINES);
  const stories = found.stories
    .flatMap(({ story, words, answers }): Change[] => {
      const tag = story.replace(/^\[|\]$/g, '').trim();
      const sentStory = sent.stories.get(tag);
      const kept = sentStory === undefined ? undefined : fresh(tag, words, answers);
      if (sentStory === undefined || kept === undefined || kept.said.length > LONGEST_LINE) {
        return [];
      }
      return [
        {
          kind: 'story',
          entry: sentStory.entry.id,
          under: sentStory.under,
          words: kept.said,
          answers: kept.passage,
          flags: flagsOf(kept.said, truthAt(sentStory.under, known), terms),
          by: terms,
        },
      ];
    })
    .slice(0, MOST_STORIES);
  return [...summary, ...others, ...stories];
}

/**
 * A profile tailored to a job: code's order, and with `ask` (their AI, run where they chose to)
 * its lines in other words and lines from stories, checked (`checkedTailoring`). A request that
 * fails, fails here: the person asked, so they're told.
 */
export async function tailor(
  of: TailorOf,
  ask?: (task: Task<ModelTailoring>) => Promise<ModelTailoring>,
): Promise<Tailoring> {
  const terms = asksOf(of.job, of.parts)?.terms ?? [];
  const order = orderFor(of.profile, terms);
  if (ask === undefined) return { changes: order, planted: [] };
  const { task, sent } = tailorRequest(of);
  const changes = checkedTailoring(await ask(task), sent, of, terms);
  const planted = findPlantedInstructions([{ source: 'job posting', text: sent.posting }]).slice(
    0,
    MOST_PLANTED,
  );
  return { changes: [...order, ...changes], planted };
}

/**
 * The request a tailoring sends their AI, and what was sent in it, for what its answer may name:
 * the same whether it's offered or asked, so what asking costs is said of what's sent.
 */
export function tailorRequest(of: TailorOf) {
  const posting = postingText(of.parts).slice(0, MOST_TEXT);
  const resume = resumeText(of.profile);
  const told = storiesText(of.profile, of.entries);
  return {
    task: tailorTask(posting, resume.text, told.text),
    sent: { posting, tagged: resume.tagged, stories: told.stories },
  };
}
