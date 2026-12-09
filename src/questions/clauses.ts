/*
 * What fillfree hears in a story without an AI (SPEC 4.14's stocking up): the story's own
 * clauses, as chips for the person to confirm. Each is their words, cut where they paused (a stop,
 * a comma, a semicolon, a new line), so nothing in a chip is fillfree's. The AI's hearing
 * (`hearStory`) finds shorter facts where there's one.
 */

/** The most chips offered, as the AI's check offers. */
const MOST = 6;

/** The fewest and most words a chip has: fewer says nothing, more is a sentence, not a fact. */
const FEWEST_WORDS = 3;
const MOST_WORDS = 14;

/** The most characters a chip has: what the check's box to fix one takes. */
const LONGEST = 80;

/**
 * A joining word at a clause's start, left off: "so I ran the handover" is "I ran the handover".
 * "and then" comes before "and", or only its "and" would come off.
 */
const JOINING = /^(and then|and|but|so|then|which|because)\s+/i;

/**
 * The clauses of a told story, in the order told, each once (whatever its case), as chips for the
 * person to confirm: split at stops, new lines, semicolons and commas (not a number's "40,000"),
 * a joining word at the start left off, and its stop too. Only those with three to fourteen words
 * that fit the check's box; none for a story told in fewer.
 */
export function clausesOf(story: string): string[] {
  const seen = new Set<string>();
  return story
    .split(/(?<=[.!?])\s+|\n+|;\s*|,\s+/)
    .map((clause) =>
      clause
        .trim()
        .replace(JOINING, '')
        .replace(/[.!?…]+$/, '')
        .trim(),
    )
    .filter((clause) => {
      const words = clause.split(/\s+/).filter((word) => word !== '').length;
      const key = clause.toLowerCase();
      if (words < FEWEST_WORDS || words > MOST_WORDS || clause.length > LONGEST || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, MOST);
}

/**
 * What fillfree hears in a story told on the Stories page: what their AI heard (`hearStory`),
 * where there's one and it heard any; else the story's own clauses, so the check works with no AI
 * too, and offers only their words.
 */
export async function heardIn(
  story: string,
  ai?: (story: string) => Promise<readonly string[]>,
): Promise<string[]> {
  const heard = ai === undefined ? [] : await ai(story).catch(() => []);
  return heard.length > 0 ? [...heard] : clausesOf(story);
}
