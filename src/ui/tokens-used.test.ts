import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Every custom property a style uses is defined somewhere: in the tokens, the global styles, or a
 * component's own (a class of one sets `--from` that another's animation reads). A name that's
 * defined nowhere is nothing at all, and the browser quietly draws without it, as a row of the
 * feed did with no line under it. Stylelint doesn't know the names, so this checks them.
 */

const SRC = resolve(import.meta.dirname, '..');

/** Names the page sets as it runs, not in a stylesheet, each with who sets it. */
const SET_AT_RUN_TIME: Readonly<Record<string, string>> = {
  '--trigger-width': 'React Aria, on a popover, as wide as the button that opened it',
  '--fit': 'FitScore, on a row’s bar, as far as its fill runs',
  '--pinned-height':
    'PanelFooter, on the panel’s footer while it’s pinned, as tall as it is with its fade',
  '--rows': 'FeedList, on the list, how tall its rows are together',
  '--over': 'FeedList, on a job’s row, how tall the rows over it are together',
  '--full': 'JobLine, on an application’s field on the welcome, how full it ends',
  '--share': 'Progress, on a target’s bar past 15, and FieldWall, on a field, as far as each fills',
  '--turn':
    'FieldWall, on a field, its turn to rise in, and Loading, on a line, its turn to fill in',
  '--up-for': 'Toasts, on a notice that goes by itself, how long it’s up',
  '--columns': 'BoardSection, on the board, each stage’s column wide or slim (`widthsOf`)',
  '--fields': 'SectionBar, on a section’s part of the bar, how many fields it has',
  '--done-to': 'SectionBar, on a section’s part, as far as its filled fields run',
  '--theirs-to': 'SectionBar, on a section’s part, as far as the person’s fields run',
  '--steps': 'TellingSteps, on the bar beside a question, how many questions there are',
  '--words-height': 'StepPage, on words that stay in view, how tall they are',
  '--travel-left': 'PinDrawing, on fillfree’s icon travelling, where the toolbar’s place is',
  '--travel-top': 'PinDrawing, on fillfree’s icon travelling, where the toolbar’s place is',
  '--travel-x': 'PinDrawing, on fillfree’s icon travelling, how far across it starts',
  '--travel-y': 'PinDrawing, on fillfree’s icon travelling, how far down it starts',
  '--held-for':
    'StepRow and the due list’s row (`LEAVING`), on a step ticked, as long as its moment',
  '--n': 'OwnPaper, on a line of someone’s own paper, its turn to land',
  '--letters': 'DraftLanding and ReadBack, on what’s gone over, how many letters it has',
  '--line-from': 'DraftLanding and ReadBack, on a line of it, the letters before it',
  '--line-letters': 'DraftLanding and ReadBack, on a line of it, how many letters it has',
};

/** Every stylesheet under `src`. */
function sheets(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sheets(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

/** The names a pattern's first group holds, in a stylesheet. */
const named = (css: string, pattern: RegExp) =>
  [...css.matchAll(pattern)].flatMap(([, name]) => (name === undefined ? [] : [name]));
const definedIn = (css: string) => named(css, /(--[\w-]+)\s*:/g);
const usedIn = (css: string) => named(css, /var\(\s*(--[\w-]+)/g);

describe('the custom properties the styles use', () => {
  it('are each defined in a stylesheet, or set as the page runs', () => {
    const all = sheets(SRC).map((path) => ({ path, css: readFileSync(path, 'utf8') }));
    const defined = new Set(all.flatMap(({ css }) => definedIn(css)));
    const nowhere = all.flatMap(({ path, css }) =>
      [...new Set(usedIn(css))]
        .filter((name) => !defined.has(name) && !(name in SET_AT_RUN_TIME))
        .map((name) => `${relative(SRC, path)}: ${name}`),
    );

    expect(nowhere).toEqual([]);
  });
});
