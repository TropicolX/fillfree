/** The why chip that's theirs alone: kept, never said in an answer nor sent to write one. */
export const THE_PAY = 'The pay';

/** What they tapped, without "The pay": what an answer, or a request to write one, may use. */
export const withoutPay = (taps: readonly string[]): string[] =>
  taps.filter((tap) => tap !== THE_PAY);
