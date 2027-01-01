import type { BankEntry } from '../bank/entry';

/*
 * The themes of the "tell me about a time" questions interviewers ask most (SPEC 4.14's coverage
 * of "common question kinds": "leadership ✓, a mistake ✗"), in fillfree's own words: each with
 * what a question on it says, found by the start of a word so "leading" and "mentored" count,
 * and the three sparks the story card offers for it. Within the sorter's "a time when"
 * (`QUESTION_KINDS`), a question is on the first theme its words say. A story is on the
 * themes it was told for, and those the person gives it: fillfree never guesses a story's theme
 * from its words, as a wrong one would hide a gap.
 */
export const STORY_THEMES = [
  {
    id: 'disagreement',
    name: 'A disagreement',
    says: /\b(disagree|disagreement|conflict|pushed back|push back|difficult (person|colleague|stakeholder|client))/,
    sparks: [
      'You and a teammate saw it differently',
      'A plan you pushed back on',
      'Someone who wanted something else',
    ],
  },
  {
    id: 'mistake',
    name: 'A mistake',
    says: /\b(fail|failed|failure|mistake|went wrong|didn't go|did not go|setback)/,
    sparks: [
      'Something you shipped that broke',
      'A call you’d make differently now',
      'A deadline that slipped',
    ],
  },
  {
    id: 'lead',
    name: 'Taking the lead',
    says: /\b(lead|led\b|took charge|initiative|owner|owned)/,
    sparks: [
      'You took charge when no one else did',
      'You got people behind a plan',
      'Someone was stuck and you stepped in',
    ],
  },
  {
    id: 'learning',
    name: 'Learning fast',
    says: /\b(learn|new skill|unfamiliar)/,
    sparks: [
      'You learned a tool in a week',
      'You got someone new up to speed',
      'You picked up something you didn’t know',
    ],
  },
  {
    id: 'deadline',
    name: 'A tight deadline',
    says: /\b(deadline|pressure|tight|urgent|prioriti[sz]e|juggl)/,
    sparks: [
      'A launch with days to spare',
      'Too much to do at once',
      'A change at the last minute',
    ],
  },
  {
    id: 'proud',
    name: 'Something you’re proud of',
    says: /\b(proud|achiev|accomplish|impact)/,
    sparks: [
      'Something you built that people use',
      'A number you moved',
      'A problem you finally cracked',
    ],
  },
  {
    id: 'helping',
    name: 'Helping someone',
    says: /\b(help|team|colleague|mentor|support)/,
    sparks: [
      'Someone was stuck and you stepped in',
      'You got someone new up to speed',
      'You took work on so others could focus',
    ],
  },
] as const;

export type StoryTheme = (typeof STORY_THEMES)[number]['id'];

/** The theme a question is on: the first whose words it says, or none. */
export function themeOf(question: string): (typeof STORY_THEMES)[number] | undefined {
  const words = question.toLowerCase().replace(/[‘’]/g, "'");
  return STORY_THEMES.find(({ says }) => says.test(words));
}

/** A kind of story: a question's theme, or any other. */
export type StoryKind = StoryTheme | 'any';

/** The kind of story a question asks for. */
export const storyKindOf = (question: string): StoryKind => themeOf(question)?.id ?? 'any';

/**
 * The entries that can answer a question, as their themes say (SPEC 4.14's fit check: "a story is
 * used only if it actually answers the question"): on a question with a theme, only the stories
 * the person keeps on it, as one on another theme, or none, doesn't answer it however new it is.
 * A question with no theme, and the other shelves, keep them all.
 */
export function fitting<Entry extends Pick<BankEntry, 'shelf' | 'questionKinds'>>(
  question: string,
  entries: readonly Entry[],
): Entry[] {
  const theme = themeOf(question)?.id;
  if (theme === undefined) return [...entries];
  return entries.filter(
    ({ shelf, questionKinds }) => shelf !== 'stories' || questionKinds.includes(theme),
  );
}

/**
 * What the bank keeps as a story's kinds (`questionKinds`), told for a question: it answers "a
 * time when", and is on the question's theme, where it has one. Told from a spark the story card
 * offers, it's on each theme that offers that spark too, in `STORY_THEMES`' order: the person
 * picked it for what happened, so it's a theme they gave the story, not one read from its words.
 */
export const kindsFor = (question: string | undefined, spark?: string): string[] => {
  const theme = question === undefined ? undefined : themeOf(question);
  return [
    'a-time-when',
    ...STORY_THEMES.flatMap(({ id, sparks }) =>
      id === theme?.id || sparks.some((each) => each === spark) ? [id] : [],
    ),
  ];
};

const isTheme = (kind: string): kind is StoryTheme => STORY_THEMES.some(({ id }) => id === kind);

/** The themes among a story's kinds, in `STORY_THEMES`' order. */
export const themesOf = (kinds: readonly string[]): StoryTheme[] =>
  STORY_THEMES.flatMap(({ id }) => (kinds.includes(id) ? [id] : []));

/**
 * A story's kinds with its themes as the person gives them on the Stories page: the kinds that
 * aren't themes kept as they are ("a-time-when"), then the themes, in `STORY_THEMES`' order.
 */
export const withThemes = (kinds: readonly string[], themes: readonly string[]): string[] => [
  ...kinds.filter((kind) => !isTheme(kind)),
  ...STORY_THEMES.flatMap(({ id }) => (themes.includes(id) ? [id] : [])),
];

/**
 * How the person's stories cover the themes, in `STORY_THEMES`' order: for each, how many stories
 * on it fillfree may use, and how many it may not, as they're kept out of answers. A theme is
 * covered by a story it may use.
 */
export function coverage(
  stories: readonly Pick<BankEntry, 'questionKinds' | 'private'>[],
): { theme: StoryTheme; name: string; stories: number; private: number }[] {
  return STORY_THEMES.map(({ id, name }) => {
    const on = stories.filter(({ questionKinds }) => questionKinds.includes(id));
    const hidden = on.filter((story) => story.private).length;
    return { theme: id, name, stories: on.length - hidden, private: hidden };
  });
}
