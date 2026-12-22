import { Tally } from '../ui/components/Tally';
import { NONE_SENT, weekParts } from './applications/head-words';

/**
 * The week's sent applications as a head says them, every week (DESIGN 7, "A head says how far
 * you've come"): "None sent yet this week" where none has gone, else "2 of 10 sent this week",
 * its count moving with what changes it ("Progress moves where it's seen").
 */
export function WeekWords({ sent, goal }: { sent: number; goal: number | null }) {
  const parts = weekParts(sent, goal);
  if (parts === undefined) return NONE_SENT;
  return (
    <>
      {parts.before}
      <Tally count={parts.sent} />
      {parts.after}
    </>
  );
}
