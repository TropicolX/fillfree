// @ts-check
/**
 * Days, times and counts are written in English, as fillfree's words are (`src/lib/written-in.ts`).
 * A formatter given no language, or `undefined`, writes in the browser's, so a German browser got
 * "3. März" and "2.000 jobs" among English words. Each call says its language: `writtenIn()`, or
 * `figure` for a count. Where the browser's own language is meant (a sheet's dates, the day a
 * week starts), the call passes it by name.
 */
const SAY_WHICH =
  'Say which language: writtenIn(), or figure() for a count (src/lib/written-in.ts).';

const TO_LOCALE = '[callee.property.name=/^toLocale(Date|Time)?String$/]';
const INTL =
  "[callee.object.name='Intl'][callee.property.name=/^(DateTimeFormat|NumberFormat|RelativeTimeFormat|ListFormat|PluralRules)$/]";

export const WORDS_SELECTORS = [
  `CallExpression${TO_LOCALE}[arguments.length=0]`,
  `CallExpression${TO_LOCALE}[arguments.0.type='Identifier'][arguments.0.name='undefined']`,
  `NewExpression${INTL}[arguments.length=0]`,
  `NewExpression${INTL}[arguments.0.type='Identifier'][arguments.0.name='undefined']`,
  `CallExpression${INTL}[arguments.length=0]`,
  `CallExpression${INTL}[arguments.0.type='Identifier'][arguments.0.name='undefined']`,
].map((selector) => ({ selector, message: SAY_WHICH }));
