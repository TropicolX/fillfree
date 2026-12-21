import base from '../../src/ui/base.css';
import tokens from '../../src/ui/tokens.css';
import page from './page.css';

/** The dark block's opening, as a rule: the tokens' own comments name it too. */
const DARK = "\n[data-theme='dark'] {";

/** The light island's opening: the extension's cards that need the person, light in dark. */
const ISLAND = "\n[data-theme='dark'] [data-theme='light'] {";

/** The tokens without the light island: the page has no such card, and sets no theme to match. */
function withoutIsland(css: string): string {
  const start = css.indexOf(ISLAND);
  const end = css.indexOf('\n}', start);
  return start < 0 || end < 0 ? css : `${css.slice(0, start)}${css.slice(end + 2)}`;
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
export const STYLE = [followingTheSystem(withoutIsland(tokens)), base, page].join('\n');
