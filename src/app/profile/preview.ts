/**
 * A long text's start, for a row on "check your profile": up to 240 characters, ending on a whole
 * word and an ellipsis ("…I know TypeScript…", never "…Node…"). The rest is the editor's to show.
 */
export function preview(text: string): string {
  if (text.length <= 240) return text;
  const start = text.slice(0, 240);
  const space = start.lastIndexOf(' ');
  return `${(space > 0 ? start.slice(0, space) : start).replace(/[\s,;:.–—-]+$/, '')}…`;
}
