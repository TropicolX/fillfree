/*
 * The typefaces documents are set in, each from Fontsource's static files, regular and bold, a file
 * a group of scripts.
 */

/**
 * Each group of scripts a typeface's file of a weight covers, in the order a character is looked
 * for: the same in every typeface, so a resume sets the same characters whichever it's in.
 */
export const SCRIPTS = ['latin', 'latin-ext', 'vietnamese', 'greek', 'cyrillic'] as const;

/** Inter, and Source Serif 4. */
export const TYPEFACES = ['inter', 'source-serif'] as const;

export type Typeface = (typeof TYPEFACES)[number];
