import { boardNamedWhole } from '../boards/names';
import { plain } from '../engine/fit';

/** What joins a job and its company in a page's title: "at", "@", a dash, a bar, a dot, a colon. */
export const JOIN = String.raw`(?:\bat\b|@|[\-–—|·:,])`;

/**
 * The company as a page's title writes it, where the title names the one whose board the page is
 * on ("Practice Studio - Harbour Pilot", on `practice-studio`'s): the words between what joins the
 * title's parts, whole, with any "Inc." after them. None where only some of a part is its name, as
 * those words may be the job's ("Harbour Pilot", on `harbour`'s), nor where they're all the title.
 * A board's name is in plain letters, so a part with none, as "Αθήνα", is no end of the company's.
 */
export function companyInTitle(title: string, board: string): string | undefined {
  const whole = title.trim();
  const joins = [...whole.matchAll(new RegExp(JOIN, 'gi'))].map(({ 0: join, index }) => ({
    start: index,
    end: index + join.length,
  }));
  const starts = [0, ...joins.map(({ end }) => end)];
  const ends = [...joins.map(({ start }) => start), whole.length];
  const parts = starts.map((start, at) => ({
    start,
    end: ends[at] ?? whole.length,
    plainly: /[a-z0-9]/.test(plain(whole.slice(start, ends[at]))),
  }));
  // Every run of the title's parts, as a name can hold what joins them: "Smith-Jones", "Pier, Inc."
  const runs = parts.flatMap((first, at) =>
    parts
      .slice(at)
      .filter((last) => first.plainly && last.plainly)
      .map((last) => whole.slice(first.start, last.end).trim()),
  );
  const [named] = runs
    .filter((run) => run !== whole && boardNamedWhole(board, run))
    .sort((one, other) => other.length - one.length);
  return named;
}
