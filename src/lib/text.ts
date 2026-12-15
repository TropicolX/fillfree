/**
 * A line with a capital at its start, as sentence case has it: "your endpoint is busy" reads
 * "Your endpoint is busy", for a line that starts with a name a sentence carries lowercase. Only
 * fillfree's own name stays lowercase there (DESIGN.md section 4).
 */
export function capitalized(line: string): string {
  return line.startsWith('fillfree') ? line : line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The dot between two things said in a row, as "Harbour Ferries · Rotterdam". The space before it
 * doesn't break, so no line starts with the dot; where the words wrap, they wrap after it.
 */
export const DOT = '\u00a0· ';
