/*
 * What reads a label or a group's name by its words alone, in any order: its words, a kind of word,
 * and whose something is, in the languages a job board has its forms in.
 */

/** That it needn't or must be answered. */
export const WHETHER = `(?:${[
  'optional|facultatif|facultative|opcional|optioneel|opzionale|facoltativo|valfritt?|frivilligt?',
  'valgfritt?|valinnainen|opcjonaln[ey]|volitelné|nepovinné|erforderlich|pflichtfeld|obligatoire',
  'obligatorio|obrigatóri[oa]|vereist|verplicht|obbligatori[oa]|obligatoriskt?|påkrævet',
  'pakollinen|wymagane|povinné',
].join('|')})`;

/** Whose something is: theirs, as a form says "your" or, in their own voice, "my". */
export const WHOSE = [
  '(?:dein|ihr|mein|eur)(?:e[mnrs]?)?|vos|votre|tes|ton|ta|mes|mon|ma|tus?|sus?|mis?|vuestr[oa]s?',
  'jouw|uw|je|mijn|(?:teu|tua|seu|sua|meu|minha)s?',
  'tuo|tuoi|tue|suo|suoi|sue|mio|mia|miei|mie|vostr[oaie]',
  'din|ditt|dit|dina|dine|min|mitt|mit|mina|mine|er|ert|era|deres|jeres|omat?',
  '(?:twoj|moj|swoj)[ea]|twój|mój|vaše|váš|tvoje|tvůj|můj',
];

/** Any one of these words, whole. */
export const word = (words: readonly string[]) => new RegExp(`^(?:${words.join('|')})$`, 'u');

/** A name or a label as its words and its numbers, apart: "Berufserfahrung1:" is two. */
export const wordsOf = (name: string): string[] =>
  name.normalize('NFKC').match(/\p{N}+|(?:\p{L}\p{M}*)+/gu) ?? [];

/** Whether some of these words are one kind, and every other one is of the kind that's beside it. */
export const madeOf = (words: readonly string[], kind: RegExp, beside: RegExp): boolean =>
  words.some((each) => kind.test(each)) &&
  words.every((each) => kind.test(each) || beside.test(each));
