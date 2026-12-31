import type { Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import type { Profile } from '../../profiles/profile';
import type { Run } from '../../tailoring/changed-words';
import { type Change, type LineAt, ordered, weightIn } from '../../tailoring/changes';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import type { Flag } from '../../tailoring/traced';
import { payWords } from '../feed/read-words';

/*
 * The words of a tailoring's changes on the Documents page: the groups they're shown in, as the
 * resume runs and names its parts; each line as the person has it; what an order puts first;
 * why a line was flagged, in one sentence they can judge it by; and what's said of asking their AI
 * for its lines, and of what came.
 */

/** A part of the resume and its changes, each with where it is among all of them. */
export interface Group {
  key: string;
  name: string;
  rows: { at: number; change: Change }[];
}

type Order = Extract<Change, { kind: 'order' }>;

/** Which part of the resume a change is in. */
function placeOf(change: Change): string {
  if (change.kind === 'order') {
    return change.of.part === 'skills' ? 'skills' : `${change.of.part} ${change.of.id}`;
  }
  if (change.kind === 'story') return `${change.under.part} ${change.under.id}`;
  return change.at.part === 'summary' ? 'summary' : `${change.at.part} ${change.at.id}`;
}

/** Where a change sits in its part: the order, then lines as they run, then stories' lines. */
function rankOf(change: Change): number {
  if (change.kind === 'order') return -2;
  if (change.kind === 'story') return Number.MAX_SAFE_INTEGER;
  return change.at.part === 'summary' || change.at.line === 'summary' ? -1 : change.at.line;
}

/** The changes in the resume's parts, in its order: the summary, jobs, projects, skills. */
export function groupsOf(profile: Profile, changes: readonly Change[]): Group[] {
  const parts: { key: string; name: string }[] = [
    { key: 'summary', name: 'Summary' },
    ...profile.experience.map(({ id, title, company }) => ({
      key: `job ${id}`,
      // A role can be saved with neither, and still needs a heading.
      name: [title, company].filter((said) => said !== '').join(', ') || 'A role without a title',
    })),
    ...profile.projects.map(({ id, name }) => ({ key: `project ${id}`, name })),
    { key: 'skills', name: 'Skills' },
  ];
  return parts.flatMap(({ key, name }) => {
    const rows = changes
      .map((change, at) => ({ at, change }))
      .filter(({ change }) => placeOf(change) === key)
      .sort((one, other) => rankOf(one.change) - rankOf(other.change));
    return rows.length === 0 ? [] : [{ key, name, rows }];
  });
}

/**
 * A line as the person has it, where a new one would go; none where it isn't there or is blank,
 * as a blank line is none to the request to their AI.
 */
export function lineOf(profile: Profile, at: LineAt): string | undefined {
  const item =
    at.part === 'summary'
      ? undefined
      : at.part === 'job'
        ? profile.experience.find(({ id }) => id === at.id)
        : profile.projects.find(({ id }) => id === at.id);
  const line =
    at.part === 'summary'
      ? profile.summary
      : at.line === 'summary'
        ? item?.summary
        : item?.highlights[at.line];
  return line?.trim() === '' ? undefined : line;
}

/** The most names an order's sentence gives; the rest are counted. */
const MOST_NAMED = 3;

/**
 * Names as runs, each marked, the most that matter first: "depots, routes and fuel", or past
 * `MOST_NAMED` "depots, routes, fuel and 4 more".
 */
function namesOf(names: readonly string[]): Run[] {
  const shown = names.slice(0, MOST_NAMED);
  const rest = names.length - shown.length;
  const runs = shown.flatMap((name, at): Run[] => {
    const last = rest === 0 ? shown.length - 1 : shown.length;
    const after = at === last ? '' : at === last - 1 ? ' and ' : ', ';
    return [
      { words: name, marked: true },
      ...(after === '' ? [] : [{ words: after, marked: false }]),
    ];
  });
  return rest === 0 ? runs : [...runs, { words: `${String(rest)} more`, marked: false }];
}

/**
 * What an order puts first, its names marked: the skills by their names, as they're short; a
 * job's or a project's lines by the posting's words they say, as the lines are long. Either way
 * the heaviest first, as the posting asks most for them.
 */
export function orderWords({ of, by, leads }: Order, profile: Profile): Run[] {
  const [opening, names] =
    of.part === 'skills'
      ? [
          'Puts first the skills this job asks for: ',
          ordered(profile.skills, ({ name }) => name, by)
            .filter(({ name }) => weightIn(name, by) > 0)
            .map(({ name }) => name),
        ]
      : ['Puts first the lines that say ', leads];
  return [{ words: opening, marked: false }, ...namesOf(names), { words: '.', marked: false }];
}

/** Why a line was flagged, in one sentence. */
export function flagWords(flag: Flag): string {
  switch (flag.kind) {
    case 'figure':
    case 'unsaid':
      return `Says ${flag.what}, which your profile doesn’t.`;
    case 'stronger':
      return `Says “${flag.what}”, more than your profile does.`;
    case 'more':
      return `Says what your profile doesn’t: ${flag.what}.`;
    case 'unconfirmed':
      return `Uses a fact you haven’t confirmed: “${flag.fact}”.`;
  }
}

/** What asking their AI does for a job's resume, and who pays. */
export const offerWords = (offer: Offer): string =>
  `Your AI says your lines in this job’s words. ${payWords(offer)}`;

/** Whether any of the changes are their AI's: a line in other words, or one from a story. */
export const hasLines = (changes: readonly Change[]): boolean =>
  changes.some(({ kind }) => kind !== 'order');

/**
 * What their AI's answer brought, for a screen reader as the lines join the changes: "Your AI’s
 * lines are here: 5 lines and 1 from your stories." None where none held, as that's said aloud.
 */
export function landedWords(changes: readonly Change[]): string | undefined {
  const lines = changes.filter(({ kind }) => kind === 'rewrite').length;
  const stories = changes.filter(({ kind }) => kind === 'story').length;
  const said = [
    lines > 0 && `${String(lines)} ${lines === 1 ? 'line' : 'lines'}`,
    stories > 0 && `${String(stories)} from your stories`,
  ].filter((part) => part !== false);
  return said.length === 0 ? undefined : `Your AI’s lines are here: ${said.join(' and ')}.`;
}

/** That none of their AI's lines held up, and what changes all the same, where anything does. */
export const noneHeldWords = (changes: readonly Change[]): string =>
  changes.length === 0
    ? 'None of your AI’s lines held up against the posting.'
    : 'None of your AI’s lines held up against the posting, so only the order changes.';

/** Why their AI can't say their lines for this job, and what would let it, as the panel says it. */
export function withoutAiWords(why: NoRoute | undefined): string {
  switch (why) {
    case undefined:
    case 'none-connected':
      return 'With an AI connected, it can say your lines in this job’s words too.';
    case 'signed-out':
      return 'Your AI is signed out. Connect it again and it can say your lines in this job’s words.';
    case 'needs-stronger':
      return 'Your AI is for small tasks. A stronger one could say your lines in this job’s words.';
    case 'needs-structured':
    case 'needs-search':
    case 'too-large':
      return 'None of your AIs can say your lines in this job’s words. Another one could.';
    case 'all-spent':
      return (
        'Your free AIs have used up today’s allowance. Once one is back, it can say your lines ' +
        'in this job’s words.'
      );
  }
}

/** How many of a tailoring's changes are in use: "5 of 7 changes in use". */
export function inUseWords({ changes, on }: Pick<KeptTailoring, 'changes' | 'on'>): string {
  const inUse = on.filter(Boolean).length;
  const named = changes.length === 1 ? 'change' : 'changes';
  return `${String(inUse)} of ${String(changes.length)} ${named} in use`;
}

/** How a job's tailoring stands, under its name in the Documents page's list of them. */
export function standingWords(kept: KeptTailoring | undefined): string {
  if (kept === undefined) return 'Changed since you tailored it';
  return kept.changes.length === 0 ? 'Already leads with what it asks' : inUseWords(kept);
}
