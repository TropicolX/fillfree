import { defaultScope, type BankEntry, type BankEntryInput } from '../../bank/entry';
import type { Profile } from '../../profiles/profile';
import type { Why } from '../../tracker/record';
import { aboutAsks, aboutFacts, type AboutFacts } from './about-you';
import { howAsks, toolsAsked, type HowAsks, type Ways } from './how-you-work';
import { opinionAsks } from './opinion';
import type { KeptTapKind, TapKind } from './seen';
import type { TapQuestion } from './TapCard';
import { skillAsks, skillFacts, type SkillFacts } from './skill-check';
import { whyAsks, whyParts, type WhyParts } from './why-here';

/**
 * What they want next, in their own words, for an about-you draft: the why shelf's entry for
 * what they want next, offered under the profile in use (SPEC 4.14). The profile's own answer
 * comes before the one every profile shares, whichever was kept first.
 */
export function wantsOf(
  entries: readonly BankEntry[],
  profile: Profile | undefined,
): string | undefined {
  const said = entries.filter(
    (entry) => entry.shelf === 'why' && entry.jobId === null && !entry.private,
  );
  const own =
    profile === undefined ? undefined : said.find((entry) => entry.profileId === profile.id);
  return (own ?? said.find((entry) => entry.profileId === null))?.words;
}

/** A tap card's questions, and what its draft is written from, as its kind has them. */
export interface TapFacts extends HowAsks {
  /** How you work: the tools it offers, the first the question's own. */
  offered: readonly string[];
  /** About you: what the resume and the bank give its draft. */
  about: AboutFacts;
  /** A skill check: the skill, the months the resume gives it, and the stories showing it. */
  skill?: SkillFacts;
  /**
   * Why: the question's parts, and those what drew them answers; any other gets a box of its own
   * (DESIGN 6, "A part what drew them can't answer").
   */
  parts?: WhyParts;
  /** Why: the line they wrote as they saved the job, in its box as the card opens. */
  line?: string;
}

/**
 * What a tap card of this kind asks for this question (DESIGN 6), from the profile in use and the
 * bank, or nothing for a skill check that can't name a skill in it, which never gets its card
 * (`captureFor`). An opinion card's views and how-you-work's uses of a tool are their AI's where
 * it gave some; without them, each card asks what it asks with none.
 */
export function tapFacts(
  question: string,
  kind: TapKind,
  {
    profile,
    profiles,
    entries,
    wants,
    today,
    views,
    taps,
    ways,
    why,
  }: {
    profile: Profile | undefined;
    /** Every profile they have, where they can be read: a skill check counts months from all. */
    profiles?: readonly Profile[] | undefined;
    /** The answer bank's entries: a skill check offers the stories among them that show it. */
    entries: readonly BankEntry[];
    /** What they want next, in their own words, where the bank has it: for about you. */
    wants?: string | undefined;
    today: Date;
    /** Their AI's views on an opinion question, where it gave some. */
    views?: readonly string[] | undefined;
    /** Their AI's taps for the question, where it sorted it: a tool's uses. */
    taps?: readonly string[] | undefined;
    /** What their AI suggests a person might do on a way-of-working question, and what for. */
    ways?: Ways | undefined;
    /** What drew them to the job, where they said as they saved it: a why card opens with it. */
    why?: Why | undefined;
  },
): TapFacts | undefined {
  const about = aboutFacts(profile, wants);
  const skill =
    kind === 'skill-check' ? skillFacts(question, profile, entries, today, profiles) : undefined;
  if (kind === 'skill-check' && skill === undefined) return undefined;
  const { asks, lineLabel, emptyWords } =
    kind === 'about-you'
      ? aboutAsks(about)
      : kind === 'opinion'
        ? opinionAsks(question, views)
        : kind === 'why'
          ? whyAsks(why?.drew)
          : skill !== undefined
            ? skillAsks(skill)
            : howAsks(
                question,
                profile,
                taps === undefined || taps.length === 0 ? undefined : taps,
                ways,
              );
  return {
    asks,
    lineLabel,
    ...(emptyWords === undefined ? {} : { emptyWords }),
    offered: kind === 'how-you-work' ? toolsAsked(question, profile) : [],
    about,
    ...(skill === undefined ? {} : { skill }),
    ...(kind === 'why' ? { parts: whyParts(question) } : {}),
    ...(kind === 'why' && why !== undefined && why.line !== '' ? { line: why.line } : {}),
  };
}

/**
 * Whether a tap card's line is the answer's heart, in a box of two lines that grows: about you, an
 * opinion, and how they work where no tool on the resume is asked about and nothing to do is
 * offered either, as the line then says how they do it.
 */
export const longLineOf = (
  kind: TapKind,
  offered: readonly string[],
  asks: readonly TapQuestion[],
): boolean =>
  kind === 'about-you' ||
  kind === 'opinion' ||
  (kind === 'how-you-work' && offered.length === 0 && !asks.some(({ id }) => id === 'what'));

/**
 * A tap card's answer as the bank keeps it on its kind's shelf (SPEC 4.14): how they work under the
 * profile in use, what's true about them on the about-me shelf for every profile, with the taps it
 * came from.
 */
export function tapEntry({
  kind,
  words,
  taps,
  profileId,
}: {
  kind: KeptTapKind;
  words: string;
  taps: readonly string[];
  profileId: string | null;
}): BankEntryInput {
  const shelf = kind === 'about-you' ? 'about-me' : 'how-i-work';
  return {
    shelf,
    profileId: defaultScope(shelf, profileId),
    words,
    taps: [...taps],
    questionKinds: [kind],
    source: 'typed',
  };
}
