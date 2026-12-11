import type { ReadOffer } from './closer-reads';

/*
 * The words of an AI's closer read on a job's detail: what asking does and who pays, said before
 * the press, and on the button about what it costs, never under, where it's known.
 */

/** A price in US cents to a tenth, rounded up so it's never said under: $0.0405 is "4.1". */
export const centsOf = (dollars: number): string =>
  String(Math.max(1, Math.ceil(dollars * 1000 - 1e-9)) / 10);

/**
 * A button that asks: "Ask, about 4.1¢", or just its word where it's free or its price isn't
 * known. `word` is what it says before the price: "Ask", "Ask again", "Try again".
 */
export const askButton = ({ free, price }: ReadOffer, word = 'Ask'): string =>
  free || price === undefined ? word : `${word}, about ${centsOf(price)}¢`;

/** Who pays: "Your Anthropic account pays for it.", "It’s free with ChatGPT." */
export function payWords({ account, free }: ReadOffer): string {
  if (free) return `It’s free with ${account}.`;
  // An endpoint of their own is named as theirs already ("your endpoint"), and may charge.
  if (account.startsWith('your '))
    return `Your ${account.slice('your '.length)} may charge for it.`;
  return `Your ${account} account pays for it.`;
}

/** What asking does, and who pays, with the profile named where more than one is kept. */
export const askWords = (offer: ReadOffer, named?: string): string =>
  `Your AI reads the posting and ${named ?? 'your profile'} and says how you fit, in its own ` +
  `words. ${payWords(offer)}`;

/** Before lines in the posting that are written for an AI. */
export const plantedWords = (count: number): string =>
  count === 1
    ? 'A line in the posting is written for an AI. fillfree didn’t follow it:'
    : 'Lines in the posting are written for an AI. fillfree didn’t follow them:';
