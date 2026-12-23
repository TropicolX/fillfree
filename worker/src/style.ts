import base from '../../src/ui/base.css';
import tokens from '../../src/ui/tokens.css';
import page from './page.css';

/** The dark block's opening, as a rule: the tokens' own comments name it too. */
const DARK = "\n[data-theme='dark'] {";

/** How a block of tokens for one part of the extension's dark theme opens, as a rule. */
const PART = "\n[data-theme='dark'] [";

/**
 * The tokens without the blocks that dress one part of the extension in dark, its cards that need
 * the person and its sheet of paper: the page has neither, and sets no theme for them to match.
 */
function withoutParts(css: string): string {
  const start = css.indexOf(PART);
  const end = css.indexOf('\n}', start);
  if (start < 0 || end < 0) return css;
  return withoutParts(`${css.slice(0, start)}${css.slice(end + 2)}`);
}

/**
 * The extension's tokens, with dark mode following the system's: the extension sets a theme from
 * a script, and the page has none. The dark block's values move into a media query, unchanged.
 */
export function followingTheSystem(css: string): string {
  const start = css.indexOf(DARK);
  const end = css.indexOf('\n}', start);
  // Without the block there's nothing to move, and the page's test says so.
  if (start < 0 || end < 0) return css;
  const dark = css.slice(start + DARK.length, end);
  return `${css.slice(0, start)}\n@media (prefers-color-scheme: dark) {\n:root {${dark}\n}\n}${css.slice(end + 2)}`;
}

/** The page's stylesheet: the extension's tokens and base styles, then the page's own. */
export const STYLE = [followingTheSystem(withoutParts(tokens)), base, page].join('\n');
