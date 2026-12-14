import type { BankEntry } from '../../bank/entry';
import { asName } from '../../bank/label';
import { monthsWith, namesSkill } from '../../engine/years';
import { withEveryJob } from '../../profiles/every-job';
import type { Profile } from '../../profiles/profile';
import { levelAsked } from '../../questions/level';
import { inSentence, sentence, type HowAsks } from './how-you-work';
import type { Tapped } from './TapCard';

/*
 * The skill check's tap card (SPEC 4.14: "level and years as taps, plus a story if one fits";
 * DESIGN 6), for a question asking their level with a skill: what it asks, and its draft, in code.
 * The draft never claims more years than the resume gives, whatever the question asks for.
 */

/** "How well do you know it?", each tap with the sentence it writes. */
const LEVELS = {
  'Learning it': (skill: string) => `I’m still learning ${skill}.`,
  Comfortable: (skill: string) => `I’m comfortable with ${skill}.`,
  Strong: (skill: string) => `I know ${skill} well.`,
  'I teach it': (skill: string) => `I know ${skill} well enough to teach it.`,
};

const isLevel = (words: string): words is keyof typeof LEVELS => words in LEVELS;

/** "How long?": each span, with the fewest months it starts at. */
const SPANS = [
  ['Under a year', 0],
  ['1 to 2 years', 12],
  ['3 to 5 years', 36],
  ['6 years or more', 72],
] as const;

/** The story question's way to pick none. */
export const NO_STORY = 'None';

/** The most stories the card offers. */
const MOST_STORIES = 3;

/** What the card knows of the skill a question asks about. */
export interface SkillFacts {
  /** The skill, in the question's own words. */
  skill: string;
  /** The months their resumes give it (`monthsWith`, from every profile), where they date it. */
  months?: number;
  /** Where their other profiles add months the profile in use doesn't give, so its note says so. */
  fromOthers?: true;
  /** The labels of the stories they've told that show it, the latest first. */
  stories: readonly string[];
}

/** The spans up to the one holding the months the resume gives, never past it. */
const spansUpTo = (months: number): string[] =>
  SPANS.filter(([, from]) => from <= months).map(([words]) => words);

/** Whole years as the card says them: "Under a year", "1 year", "2 years". */
const yearsWords = (months: number): string => {
  const years = Math.floor(months / 12);
  return years === 0 ? 'Under a year' : years === 1 ? '1 year' : `${String(years)} years`;
};

/**
 * The stories they've told that show a skill: those on the story shelf whose label, words or
 * confirmed facts name it (`namesSkill`), offered under this profile and never private, the
 * latest first, each label once, three at most.
 */
export function storiesShowing(
  skill: string,
  entries: readonly BankEntry[],
  profileId: string | null,
): string[] {
  return (
    entries
      .flatMap((entry) =>
        entry.shelf === 'stories' &&
        !entry.private &&
        entry.label !== '' &&
        (entry.profileId === null || entry.profileId === profileId) &&
        namesSkill(
          [
            entry.label,
            entry.words,
            ...entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => text),
          ],
          skill,
        )
          ? [entry]
          : [],
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      // Each as a name is shown, starting with a capital, as on the Stories page.
      .map(({ label }) => asName(label))
      .filter((label, at, labels) => {
        // Each label once, as a chip is known by its words, and never one that reads as the way to
        // pick none.
        const same = (other: string) => other.toLowerCase() === label.toLowerCase();
        return !same(NO_STORY) && labels.findIndex(same) === at;
      })
      .slice(0, MOST_STORIES)
  );
}

/**
 * What the card knows for a question asking their level with a skill, or nothing for another: the
 * months counted from the jobs on all their profiles (`withEveryJob`), as code's years answers
 * are, and the stories offered under the profile in use.
 */
export function skillFacts(
  question: string,
  profile: Profile | undefined,
  entries: readonly BankEntry[],
  now: Date,
  profiles: readonly Profile[] = [],
): SkillFacts | undefined {
  const skill = levelAsked(question);
  if (skill === undefined) return undefined;
  const asked = { of: 'skill', skill } as const;
  const months = monthsWith(withEveryJob(profile, profiles), asked, now);
  const own = monthsWith(profile, asked, now);
  return {
    skill,
    ...(months === undefined ? {} : { months }),
    ...(months !== undefined && months !== own ? { fromOthers: true as const } : {}),
    stories: storiesShowing(skill, entries, profile?.id ?? null),
  };
}

/**
 * The skill check's tap questions (DESIGN 6): how well they know it; how long, where their resumes
 * date it, offering only the spans up to theirs, which is picked already and said under it ("on
 * your resumes" where other profiles add to it); and a story that shows it, where one does, or
 * none.
 */
export function skillAsks({ months, fromOthers, stories }: SkillFacts): HowAsks {
  const choices = (words: readonly string[]) => words.map((each) => ({ id: each, words: each }));
  const asks: HowAsks['asks'] = [
    {
      id: 'level',
      prompt: 'How well do you know it?',
      choices: choices(Object.keys(LEVELS)),
      many: false,
    },
  ];
  if (months !== undefined) {
    const spans = spansUpTo(months);
    asks.push({
      id: 'long',
      prompt: 'How long?',
      choices: choices(spans),
      many: false,
      picked: spans.slice(-1),
      note: `${yearsWords(months)} on your ${fromOthers === true ? 'resumes' : 'resume'}`,
    });
  }
  if (stories.length > 0) {
    asks.push({
      id: 'story',
      prompt: 'A story that shows it?',
      choices: choices([...stories, NO_STORY]),
      many: false,
    });
  }
  return { asks, lineLabel: 'In your own words (optional)' };
}

/**
 * The skill check's draft, in code: how well they know it, how long, never past the span the
 * resume gives, a story that shows it, then their line. The resume's own span is said as its
 * whole years ("2 years", not "1 to 2 years"); a shorter one they picked, in its own words. Empty
 * where nothing was tapped or said.
 */
export function skillDraft(tapped: Tapped, line: string, facts: SkillFacts): string {
  const { skill, months, stories } = facts;
  const level = tapped['level']?.find(isLevel);
  const allowed = months === undefined ? [] : spansUpTo(months);
  const span = tapped['long']?.find((words) => allowed.includes(words));
  // The resume's own span says what it holds exactly: the last one offered.
  const long =
    span === undefined || months === undefined
      ? undefined
      : span === allowed.at(-1)
        ? inSentence(yearsWords(months))
        : inSentence(span);
  const story = tapped['story']?.find((words) => stories.includes(words));
  const said = [
    level === undefined ? '' : LEVELS[level](skill),
    long === undefined ? '' : `I’ve worked with ${level === undefined ? skill : 'it'} for ${long}.`,
    story === undefined ? '' : sentence(`One example: ${inSentence(story)}`),
    line.trim() === '' ? '' : sentence(line.trim()),
  ];
  return said.filter((each) => each !== '').join(' ');
}
