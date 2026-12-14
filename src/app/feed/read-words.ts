import { saidPrice, type Offer } from '../../ai/offer';

/*
 * The words of an AI's closer read on a job's detail: what asking does and who pays, said before
 * the press, and on the button about what it costs, never under, where it's known.
 */

/** A price in US cents to a tenth, rounded up so it's never said under: $0.0405 is "4.1". */
export const centsOf = (dollars: number): string => String(saidPrice(dollars) / 10);

/**
 * A button that asks: "Ask, about 4.1¢", or just its word where it's free or its price isn't
 * known. `word` is what it says before the price: "Ask", "Ask again", "Try again".
 */
export const askButton = ({ free, price }: Offer, word = 'Ask'): string =>
  free || price === undefined ? word : `${word}, about ${centsOf(price)}¢`;

/** Who pays: "Your Anthropic account pays for it.", "It’s free with ChatGPT." */
export function payWords({ account, free }: Offer): string {
  if (free) return `It’s free with ${account}.`;
  // An endpoint of their own is named as theirs already ("your endpoint"), and may charge.
  if (account.startsWith('your '))
    return `Your ${account.slice('your '.length)} may charge for it.`;
  return `Your ${account} account pays for it.`;
}

/** What asking does, and who pays, with the profile named where more than one is kept. */
export const askWords = (offer: Offer, named?: string): string =>
  `Your AI reads the posting and ${named ?? 'your profile'} and says how you fit, in its own ` +
  `words. ${payWords(offer)}`;

/** Where lines written for an AI were found, and whether their AI has read them yet. */
export interface PlantedAt {
  on?: 'posting' | 'page';
  read?: boolean;
}

/** Before lines written for an AI: in the posting, or on the application's page. */
export function plantedWords(
  count: number,
  { on = 'posting', read = true }: PlantedAt = {},
): string {
  const where = on === 'posting' ? 'in the posting' : 'on this page';
  const follow = read ? 'didn’t follow' : 'won’t follow';
  return count === 1
    ? `A line ${where} is written for an AI. fillfree ${follow} it:`
    : `Lines ${where} are written for an AI. fillfree ${follow} them:`;
}
