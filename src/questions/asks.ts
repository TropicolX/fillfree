import type { BankEntry } from '../bank/entry';
import type { QuestionKind } from './kind-names';
import { whatToAsk, type Asking, type WhatToAsk } from './missing';

/**
 * What a question of an application asks of the person: what `whatToAsk` says, or, where that's
 * the capture card and the application has had its one, or the person said not to ask about the
 * kind again, left for them ("draft from my resume for now", or their own words).
 */
export type AskFor =
  WhatToAsk | { ask: 'left'; kind: QuestionKind; why: 'one-a-time' | 'not-asked' };

/** A question of an application: its kind, and the entries that can answer it (`fitting`). */
export interface Asked {
  kind: QuestionKind;
  fits: readonly BankEntry[];
}

/**
 * What each of an application's questions asks of the person (SPEC 4.14): at most one new capture,
 * for the first question that needs one, so an application with three uncovered questions opens
 * one card. A kind they turned off ("don't ask me this kind again") opens none.
 */
export function asksFor(
  questions: readonly Asked[],
  entries: readonly BankEntry[],
  asking: Asking,
  notAsked: readonly QuestionKind[],
): AskFor[] {
  let captured = false;
  return questions.map(({ kind, fits }): AskFor => {
    const what = whatToAsk(kind, entries, asking, fits);
    if (what.ask !== 'capture') return what;
    if (notAsked.includes(kind)) return { ask: 'left', kind, why: 'not-asked' };
    if (captured) return { ask: 'left', kind, why: 'one-a-time' };
    captured = true;
    return what;
  });
}
