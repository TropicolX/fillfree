import { characterOf, inCharacters } from '../../src/feed/plain-words';

/*
 * What a site says of a job in a few words, such as its title, as a person would read it. Those are
 * meant to be plain words, but many sites give them as they're written for a page: "R&amp;D", some
 * more than once over, or with its tags.
 */

/** The most times that words are taken to have been written so: "R&amp;amp;amp;D" is three. */
const MOST_TIMES = 5;
/** The tags that are left in some. What else stands between those signs is meant to be read. */
const TAGS =
  /<\/?(?:a|b|br|div|em|font|h[1-6]|hr|i|img|li|ol|p|small|span|strong|su[bp]|u|ul)(?:\s[^<>]*)?\/?>/gi;
/**
 * An object that a site's program wrote in place of what's in it, as Java names one, and all after
 * it, which is the rest of the page: "Cook com.kelpline.jobs.ListItem@3f2b8c1e 20270311 Ystad".
 */
const OBJECT = /(?:^|\s)[a-z]\w*(?:\.\w+){2,}@[\da-f]{4,8}(?![\w.-]).*$/s;
/** What says only where a word can be broken, which nobody sees and no search would find. */
const UNSEEN = /[\u00ad\u200b\u2060\ufeff]/g;
/** Some that a site gave by their numbers on Windows, and were read by their own before this. */
const WINDOWS = /[\u0080-\u009f]/g;

/** Some words of a site as they're read. */
export function asRead(words: string): string {
  let read = words;
  for (let times = 0; times < MOST_TIMES && read.includes('&'); times += 1) {
    read = inCharacters(read);
  }
  return read
    .replace(WINDOWS, (one) => characterOf(one.charCodeAt(0)))
    .replace(OBJECT, '')
    .replace(TAGS, ' ')
    .replace(UNSEEN, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();
}
