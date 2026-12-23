import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The name each component file under src gives the card's styles, where it draws with them. */
function drawingCards(folder: string): [path: string, name: string][] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return drawingCards(path);
    if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) return [];
    const name = /import (\w+) from '[^']*\/card\.module\.css'/.exec(
      readFileSync(path, 'utf8'),
    )?.[1];
    return name === undefined ? [] : [[path, name]];
  });
}

it('marks every card that needs the person by its ground, so dark draws what’s on it in its gold', () => {
  // DESIGN 5.1, "The card that needs you is gold in dark": the card's own class, at each place it's
  // used, goes with its ground's mark.
  const unmarked = drawingCards(src).flatMap(([path, name]) => {
    const code = readFileSync(path, 'utf8');
    const cards = code.match(new RegExp(`\\b${name}\\['card'\\]`, 'g'))?.length ?? 0;
    const marked = code.match(/data-ground="attention"|'data-ground': 'attention'/g)?.length ?? 0;
    return cards === marked
      ? []
      : [`${relative(src, path)}: ${String(cards)} cards, ${String(marked)} marked`];
  });

  expect(unmarked).toEqual([]);
});
