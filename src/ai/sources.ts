import type { Quoted, Source } from './provider';

/**
 * The pages a search found, each once by its address, in the order first found, with the first
 * title any of them gave: OpenAI's sources come without one, and its citations with one.
 */
export function onceEach(pages: readonly Source[]): Source[] {
  const kept = new Map<string, Source>();
  for (const { url, title } of pages) {
    const seen = kept.get(url);
    if (seen === undefined) kept.set(url, { url, title });
    else if (seen.title === '' && title !== '') seen.title = title;
  }
  return [...kept.values()];
}

/**
 * The pages an answer cites with the words it quotes from each: a page once, in the order first
 * cited, with the first title any citation gave, and each passage once, in order. A citation that
 * quotes nothing adds no page.
 */
export function quotedOnce(cites: readonly (Source & { words: string })[]): Quoted[] {
  const kept = new Map<string, { url: string; title: string; words: string[] }>();
  for (const { url, title, words } of cites) {
    const said = words.trim();
    if (said === '') continue;
    const seen = kept.get(url);
    if (seen === undefined) kept.set(url, { url, title, words: [said] });
    else {
      if (seen.title === '' && title !== '') seen.title = title;
      if (!seen.words.includes(said)) seen.words.push(said);
    }
  }
  return [...kept.values()];
}
