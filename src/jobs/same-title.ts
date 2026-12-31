/** The most a search's words are kept to, in the address and in a saved search. */
export const LONGEST = 200;

/**
 * A title as two jobs have the same one: whatever its capitals, and as far as a search's address
 * keeps it.
 */
export const sameTitle = (title: string): string => title.slice(0, LONGEST).trim().toLowerCase();
