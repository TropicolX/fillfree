import { postingIn, type PostingData } from './posting-data';

/*
 * What a page's own data says of its job, as search engines read it, and its description as markup.
 * The page is one that's shown, or one that was asked for and only parsed.
 */

/** Where a page says its own data: its `ld+json` scripts' text, read as data, never run. */
export const dataOf = (page: Document): string[] =>
  [...page.querySelectorAll('script[type="application/ld+json"]')].map(
    (script) => script.textContent,
  );

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * A description as markup: markup as it is; markup written escaped, read; plain text in
 * paragraphs at its blank lines, with its other line breaks kept.
 */
export function markupOf(description: string): string {
  if (description.includes('<')) return description;
  // Its character references read once, so escaped markup is markup, and "R&amp;D" is "R&D".
  const text = new DOMParser().parseFromString(description, 'text/html').documentElement
    .textContent;
  if (/<\/?[a-z]/i.test(text)) return text;
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${escaped(paragraph.trim()).replaceAll('\n', '<br>')}</p>`)
    .join('');
}

/** The job a page's data names: none where it names none. */
export const jobIn = (page: Document): PostingData | undefined => postingIn(dataOf(page));
