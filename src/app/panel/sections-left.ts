/**
 * The form's sections once a run is over, each with anything left saying how much ("2 left"),
 * as the line over them counts what's left for the person: after a fill, and after the agent's
 * run (DESIGN 7, "The agent's run has a fill's ways back"). Where the form needs none of what's
 * left in a section, the row says so ("1 left, optional"), as a run leaves those for the person
 * to fill or not, and a finish that says the form is ready to submit is true over them.
 */
export const withLeft = <T extends { left: number; needed: number; state: string }>(
  sections: readonly T[],
): (T & { note?: string })[] =>
  sections.map((section) =>
    section.left > 0 && section.state !== 'done'
      ? {
          ...section,
          note: `${String(section.left)} left${section.needed === 0 ? ', optional' : ''}`,
        }
      : section,
  );
