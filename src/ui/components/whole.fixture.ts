/**
 * The hyphen-joined words under `root` that a line break splits at a hyphen: "sign-ins" set as
 * "sign-" at the end of one line and "ins" at the start of the next. It uses nothing from outside
 * itself, so a Playwright test can hand it to the page as it is.
 */
export function splitAtHyphens(root: Node = document.body): string[] {
  const split: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (const word of text.matchAll(/[A-Za-z0-9.]+(?:-[A-Za-z0-9.]+)+/gu)) {
      for (let at = word[0].indexOf('-'); at !== -1; at = word[0].indexOf('-', at + 1)) {
        const hyphen = document.createRange();
        hyphen.setStart(node, word.index + at);
        hyphen.setEnd(node, word.index + at + 1);
        const next = document.createRange();
        next.setStart(node, word.index + at + 1);
        next.setEnd(node, word.index + at + 2);
        const [before, after] = [hyphen.getBoundingClientRect(), next.getBoundingClientRect()];
        // Half a line lower: the letter after the hyphen starts the next line.
        if (before.width > 0 && after.width > 0 && after.top > before.top + before.height / 2) {
          split.push(word[0]);
        }
      }
    }
  }
  return split;
}
