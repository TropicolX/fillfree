import type { PostingPart } from '../boards/description';
import type { Listed } from '../boards/listed';
import { factsOf, type Facts } from '../jobs/facts';
import { asksOf, type PostingAsks } from '../jobs/fit/asks';
import { supportIn, type Support } from '../jobs/support';

/**
 * What the board says of a job beside where it is: what its list gives, and what its posting's words
 * ask and offer, once they're read into parts.
 */
export function workedOutOf(
  listed: Listed,
  company: string,
  parts: readonly PostingPart[],
): Facts & Support & { asks?: PostingAsks } {
  const { title, place } = listed;
  const asks = asksOf({ title, company, place }, parts);
  return { ...factsOf(listed), ...supportIn(title, parts), ...(asks && { asks }) };
}
