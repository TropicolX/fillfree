export interface PillChoice {
  id: string;
  words: string;
  /** What it's about, read under its words, where they're only its name. */
  more?: string;
  /** Whether it's the way to others, such as "Something else", and no answer itself. */
  isQuiet?: boolean;
}

/**
 * The most characters a choice has to sit two to a row: "In two weeks" does, and "Yes, but I'll
 * need sponsorship later" doesn't.
 */
const LONG = 24;

/**
 * Whether pill answers go one a row: when any is too long to share one, it gets the row's width
 * rather than wrapping into a tall pill beside a short one.
 */
export const stacked = (choices: readonly PillChoice[]): boolean =>
  choices.some(({ words }) => words.length > LONG);
