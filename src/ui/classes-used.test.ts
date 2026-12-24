import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Every class a component asks its stylesheet for by name is in that stylesheet. One that isn't is
 * `undefined`, and the component is drawn without it, with nothing said by the build, the types or
 * Stylelint: a sheet written over by another's rules leaves its own component unstyled. A class
 * asked for by a value (`styles[variant]`) isn't checked here, as its name is only known as it runs.
 */

const SRC = resolve(import.meta.dirname, '..');

/** Every component and module under `src`, its tests left out. */
function modules(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return modules(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : [];
  });
}

/** What each of a pattern's groups holds, in the text, for each match. */
const found = (text: string, pattern: RegExp) =>
  [...text.matchAll(pattern)].map(([, ...groups]) => groups);

/** The classes a stylesheet has a rule for. */
function classesIn(path: string): ReadonlySet<string | undefined> {
  const rules = readFileSync(path, 'utf8').replaceAll(/\/\*[\s\S]*?\*\//g, '');
  return new Set(found(rules, /\.([A-Za-z_][\w-]*)/g).flat());
}

/** The classes asked for by name in a module, each with the stylesheet it's asked of. */
function askedIn(path: string): { sheet: string; name: string }[] {
  const code = readFileSync(path, 'utf8');
  return found(code, /import (\w+) from '([^']+\.module\.css)'/g).flatMap(([styles, from]) =>
    found(code, new RegExp(String.raw`\b${styles ?? ''}\[\s*'([\w-]+)'`, 'g')).map(([name]) => ({
      sheet: resolve(dirname(path), from ?? ''),
      name: name ?? '',
    })),
  );
}

describe('the classes the components ask for', () => {
  const asked = modules(SRC).flatMap((path) => askedIn(path).map((one) => ({ path, ...one })));

  it('are each in the stylesheet they’re asked of', () => {
    const missing = asked
      .filter(({ sheet, name }) => !classesIn(sheet).has(name))
      .map(
        ({ path, sheet, name }) => `${relative(SRC, path)}: ${name}, in ${relative(SRC, sheet)}`,
      );

    expect(missing).toEqual([]);
  });

  it('are found, so an empty list isn’t a check that reads nothing', () => {
    expect(asked.length).toBeGreaterThan(1000);
  });
});
