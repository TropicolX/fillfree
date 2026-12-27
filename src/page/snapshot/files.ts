import { askedIn, asksOnly } from './question';
import { rendered } from './rendered';
import { seenText } from './text';

/** A file's name, as the whole of what an element says: no hint, such as "Accepted: .doc, .pdf". */
const FILE_NAME =
  /^[^/\\]*[^/\\\s.,:;(]\.(?:pdf|docx?|pptx?|xlsx?|odt|rtf|txt|pages|md|png|jpe?g|webp|zip)$/i;

/**
 * The part of a form that asks for this input and nothing else. It ends at the input's own group,
 * and before another question's label: that question's input may be gone, as Greenhouse takes one
 * away once it has a file.
 */
function blockOf(input: HTMLInputElement): Element | undefined {
  const asked = askedIn(input);
  let block: Element | undefined;
  for (let at = input.parentElement; at !== null; at = at.parentElement) {
    if (at instanceof HTMLFormElement || !asksOnly(at, [input])) break;
    if ([...at.querySelectorAll('label')].some((label) => !asked.includes(label))) break;
    block = at;
    if (at.matches('fieldset, [role="group"]')) break;
  }
  return block;
}

/** Whether a file's name has a button beside it, to take the file out: not the one that adds one. */
function canBeTakenOut(named: Element, input: HTMLInputElement): boolean {
  let row = named.parentElement;
  while (row !== null && row.querySelector('button, [role="button"]') === null) {
    row = row.parentElement;
  }
  return row?.contains(input) === false;
}

/** Whether an element is, or is in, a link to a file, as one to fill in and send back is. */
const linksToAFile = (named: Element) => named.closest('a')?.protocol.startsWith('http') === true;

/**
 * Where the page still shows a file its site has taken, by this name: the innermost element that
 * says it and nothing more. None for words that aren't a file's name.
 */
export function shownFile(page: Document, name: string): Element | undefined {
  const words = name.replace(/\s+/g, ' ').trim();
  if (!FILE_NAME.test(words)) return undefined;
  const says = (each: Element) => each.textContent.includes(name);
  return [...rendered(page.body)]
    .filter((each) => says(each) && ![...each.children].some(says))
    .find((each) => seenText(each) === words && !linksToAFile(each));
}

/**
 * The names of files listed in the part of the form that asks for this input alone, each with a
 * button to take it out.
 */
const listedBeside = (input: HTMLInputElement): Element[] =>
  [...(blockOf(input)?.querySelectorAll('*') ?? [])]
    .filter((each) => each.childElementCount === 0 && FILE_NAME.test(seenText(each)))
    .filter((named) => canBeTakenOut(named, input) && !linksToAFile(named));

/** How long a page may take to draw a file as gone once its input is emptied, in milliseconds. */
const GOING = 500;

/**
 * Where a site still lists a file beside the input it was just taken out of, once the page has had
 * a moment to take it away: none as soon as it has, and none for a field that takes no files. One
 * listed beside another input is that one's.
 */
export async function staysBeside(
  input: Element | undefined,
  name: string,
): Promise<Element | undefined> {
  if (!(input instanceof HTMLInputElement) || input.type !== 'file') return undefined;
  const words = name.replace(/\s+/g, ' ').trim();
  const find = () => listedBeside(input).find((each) => seenText(each) === words);
  const until = Date.now() + GOING;
  while (find() !== undefined && Date.now() < until) {
    await new Promise<void>((done) => {
      setTimeout(done, 25);
    });
  }
  return find();
}

/**
 * The files a file input holds, by name. Some sites (Personio, Teamtailor) take each file out of
 * the input, list it beside, and draw an empty input for the next: then it's the ones listed, each
 * with a button to take it out, in the part of the form that asks for this input alone.
 */
export function filesIn(input: HTMLInputElement): string[] {
  const held = [...(input.files ?? [])].map(({ name }) => name);
  if (held.length > 0) return held;
  return listedBeside(input).map((named) => seenText(named));
}
