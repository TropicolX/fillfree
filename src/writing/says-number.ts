/** Numbers in words, but "one", which is seldom a count: "one of us", "the one who", "one day". */
const COUNTS =
  'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve' +
  '|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty' +
  '|(hundred|thousand|million|billion|dozen)s?|half|double|triple|twice';

/** What "one" measures where it's a count: "in one week". "One day" is only some day. */
const MEASURES = 'second|minute|hour|week|weekend|month|quarter|year|sprint|percent|third';

/**
 * A figure: digits, or a number in words, each a whole word in any language's letters: "tenía"
 * isn't "ten". "Not one was late" says none, which is a figure too.
 */
const NUMBER = new RegExp(
  `\\d|(?<![\\p{L}\\p{N}])(${COUNTS}|(?<=\\bnot )one|one(?= (${MEASURES})(?![\\p{L}\\p{N}])))(?![\\p{L}\\p{N}])`,
  'iu',
);

/** Whether some writing says a number, in digits or in words: how many, how long, how much. */
export const saysNumber = (text: string): boolean => NUMBER.test(text);
