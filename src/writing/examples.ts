import type { StoryTheme } from '../questions/themes';

/*
 * Answers that show a person's AI how such an answer moves (SPEC 4.14: "It sees two or three human
 * examples"). They're to learn from, never to copy: each has the words that are its own story's,
 * and an answer with one the person never gave is turned down (`echoes.ts`).
 */

export interface Example {
  /** The kinds of story it shows. */
  themes: readonly StoryTheme[];
  words: string;
  /**
   * What it's about, in words another story seldom needs: "discount", and "discounts" with it. One
   * that's said in more than one way has each: "apology" and "apologise".
   */
  about: readonly (string | readonly [string, ...string[]])[];
}

export const EXAMPLES: readonly Example[] = [
  {
    themes: ['mistake', 'learning'],
    words:
      'At my last job I sent a discount email to about 400 customers and the code didn’t work. I had tested it, but only on my own account, and I didn’t realise staff accounts were set up differently. We started getting complaints maybe 20 minutes later. I told my manager and we got a new code out that same morning with a short apology. It wasn’t a huge deal in the end but I felt terrible about it. Now I always get someone else to try the code before anything goes out.',
    about: [
      'discount',
      'staff account',
      'my own account',
      ['apology', 'apologise', 'apologize'],
      ['400', 'four hundred'],
      ['20 minute', 'twenty minute'],
    ],
  },
  {
    themes: ['disagreement', 'lead'],
    words:
      'My teammate wanted to rewrite our checkout page and I didn’t, because we had a release in two weeks and I thought we’d break something. We went back and forth on the PR for about two days. Eventually I just called him, and it turned out he was mostly worried about one part that kept causing bugs. So we fixed that part and left the rest until after the release. We did do the rewrite later, and he was right that it needed it.',
    about: ['checkout', ['PR', 'pull request'], 'causing bugs', 'back and forth'],
  },
];
