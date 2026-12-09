import type { Profile } from '../../profiles/profile';
import { sentence, type HowAsks } from './how-you-work';
import type { Tapped } from './TapCard';

/** What an about-you answer can say (DESIGN 6), as the card's taps. */
export const ABOUT = {
  now: 'What I do now',
  good: 'What I’m good at',
  next: 'What I want next',
  outside: 'Something outside work',
} as const;

/** The most skills "What I'm good at" names. */
const MOST_SKILLS = 3;

/**
 * The about-you card's question: a few taps, then their own words (SPEC 4.14). Only taps the
 * resume or the bank can say something true for are offered, so none does nothing; "Something
 * outside work" always is, as its words are theirs, in the line.
 */
export function aboutAsks(facts: AboutFacts): HowAsks {
  const behind: Readonly<Record<keyof typeof ABOUT, boolean>> = {
    now: facts.now !== undefined,
    good: facts.skills.length > 0,
    next: facts.wants !== undefined,
    outside: true,
  };
  return {
    asks: [
      {
        id: 'about',
        prompt: 'Pick a few',
        choices: (Object.keys(ABOUT) as (keyof typeof ABOUT)[])
          .filter((tap) => behind[tap])
          .map((tap) => ({ id: ABOUT[tap], words: ABOUT[tap] })),
        many: true,
      },
    ],
    lineLabel: 'In your own words (optional)',
  };
}

/** What an about-you draft is written from: only what's true on the resume and in the bank. */
export interface AboutFacts {
  /** The job they're in, or left last, and whether they're still in it. */
  now?: { title: string; company: string; current: boolean };
  skills: readonly string[];
  /** What they want next, in their own words (the why shelf's "What I want next"). */
  wants?: string;
}

/** What the resume and the bank give an about-you draft. */
export function aboutFacts(profile: Profile | undefined, wants?: string): AboutFacts {
  const jobs = [...(profile?.experience ?? [])].sort(
    (a, b) =>
      Number(b.current) - Number(a.current) || (b.end ?? '9999').localeCompare(a.end ?? '9999'),
  );
  const job = jobs.find(({ title, company }) => title !== '' && company !== '');
  const said = wants?.trim();
  return {
    ...(job === undefined
      ? {}
      : { now: { title: job.title, company: job.company, current: job.current } }),
    skills: (profile?.skills ?? []).slice(0, MOST_SKILLS).map(({ name }) => name),
    ...(said === undefined || said === '' ? {} : { wants: said }),
  };
}

const listed = (words: readonly string[]): string =>
  words.length <= 1
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`;

/**
 * The about-you draft, in code (SPEC 4.14): a sentence for each tap the resume or the bank can
 * say something true for, in the order the card offers them, then their own words. A tap with
 * nothing behind it ("Something outside work" is only ever their line) adds nothing rather than
 * a guess. Taps alone make a short answer. Empty where there's nothing to write from.
 */
export function aboutDraft(tapped: Tapped, line: string, facts: AboutFacts): string {
  const picked = new Set(tapped['about'] ?? []);
  const said: string[] = [];
  if (picked.has(ABOUT.now) && facts.now !== undefined) {
    // A job they've left is said as one, so nothing claims a job they no longer have.
    const { company, title, current } = facts.now;
    said.push(
      current
        ? `I work at ${company} as ${title}.`
        : `Most recently, I worked at ${company} as ${title}.`,
    );
  }
  if (picked.has(ABOUT.good) && facts.skills.length > 0) {
    said.push(`I’m good at ${listed(facts.skills)}.`);
  }
  if (picked.has(ABOUT.next) && facts.wants !== undefined) said.push(sentence(facts.wants));
  if (line.trim() !== '') said.push(sentence(line.trim()));
  return said.join(' ');
}
