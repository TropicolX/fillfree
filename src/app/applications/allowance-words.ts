import type { Allowance } from '../../ai/allowance';

/*
 * What's left of today's free allowance, said beside "Start applying" (SPEC 4.9's "Show what's
 * left"): roughly how many of the applications up next it covers, from what's left and the
 * requests an application has taken, and plainly where a limit isn't known yet. Every number is
 * one fillfree counted or was told.
 */

/** A free AI the agent can run on, named as the person knows it, with its allowance today. */
export interface NamedAllowance extends Allowance {
  /** As a sentence names it: "your Gemini key", "the free AI with OpenRouter". */
  name: string;
}

export interface AllowanceToday {
  allowances: readonly NamedAllowance[];
  /** The requests an application has taken, on average, where any has been worked on. */
  average?: number;
}

const requests = (count: number) =>
  count === 1 ? '1 request' : `${count.toLocaleString()} requests`;

const capital = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** How far what's left goes, for the applications up next. */
function covers(left: number, average: number, upNext: number): string {
  const about = Math.floor(left / average);
  if (about >= upNext)
    return upNext === 1
      ? 'enough for the one up next'
      : `enough for all ${upNext.toLocaleString()} up next`;
  if (about === 0) return 'likely not enough for one application';
  return `enough for about ${about.toLocaleString()} of the ${upNext.toLocaleString()} up next`;
}

/** The line beside "Start applying", or nothing where no free AI the agent can run on is connected. */
export function allowanceWords(
  { allowances, average }: AllowanceToday,
  upNext: number,
): string | undefined {
  const known = allowances.filter(
    (each): each is NamedAllowance & { left: number } => each.left !== undefined,
  );
  const unknown = allowances.filter(({ left }) => left === undefined);
  const said: string[] = [];
  if (known.length > 0) {
    const left = known.reduce((sum, { left: each }) => sum + each, 0);
    if (left === 0) {
      said.push('Your free AIs have used up today’s allowance.');
    } else if (average === undefined || average <= 0) {
      said.push(`${requests(left)} left on your free AIs today.`);
    } else {
      said.push(`${requests(left)} left on your free AIs today, ${covers(left, average, upNext)}.`);
    }
  }
  for (const { name, used } of unknown) {
    said.push(`${capital(name)}’s daily limit isn’t known yet: ${requests(used)} today.`);
  }
  return said.length === 0 ? undefined : said.join(' ');
}
