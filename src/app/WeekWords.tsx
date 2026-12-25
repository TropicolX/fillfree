import { Tally } from '../ui/components/Tally';
import { NONE_SENT, weekAfterTotal, weekParts } from './applications/head-words';

/**
 * The week's sent applications as a head says them, every week (DESIGN 7, "A head says how far
 * you've come"): "None sent yet this week" where none has gone, else "2 of 10 sent this week",
 * its count moving with what changes it ("Progress moves where it's seen").
 * With the search's `total` said before it, the week as it goes after that: "none yet this week",
 * "2 this week".
 */
export function WeekWords({
  sent,
  goal,
  total = 0,
}: {
  sent: number;
  goal: number | null;
  /** How many were ever sent, where that's said just before. */
  total?: number;
}) {
  const parts = total > 0 ? weekAfterTotal(total, sent, goal) : weekParts(sent, goal);
  if (parts === undefined) return NONE_SENT;
  if (typeof parts === 'string') return parts;
  return (
    <>
      {parts.before}
      <Tally count={parts.sent} />
      {parts.after}
    </>
  );
}
