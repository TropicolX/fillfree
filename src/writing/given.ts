import { numbersIn } from '../questions/facts';
import type { Answering } from './write';

/*
 * What an answer may say of their figures (SPEC 4.14): the check holds a draft to them
 * (`checked.ts`), and the request holds the rest back from their words (`write.ts`).
 */

/**
 * The figures an answer may say: those in the facts they confirmed where the entry has facts
 * (only confirmed chips reach an answer, SPEC 4.14), else in their own words; and in what they
 * tapped, where and when it happened, the question itself, and the company's hooks they ticked,
 * each in the company's own words, checked against the page it came from.
 */
export function figuresGiven(answering: Answering): Set<string> {
  const { question, entry, ticked = [] } = answering;
  const when = [entry.when?.start ?? '', entry.when?.end ?? ''].join(' ');
  return numbersIn(
    [
      toldIn(answering),
      entry.taps.join('\n'),
      entry.where?.name ?? '',
      when,
      question,
      ...ticked,
    ].join('\n'),
  );
}

/** What they told, as figures are held to it: the facts they confirmed, else their words. */
export function toldOf({ facts, words }: Answering['entry']): string {
  const confirmed = facts.filter((fact) => fact.confirmed).map(({ text }) => text);
  return facts.length > 0 ? confirmed.join('\n') : words;
}

/** What they told, and what they said for each part of the question. */
export const toldIn = ({ entry, theirParts = [] }: Answering): string =>
  [toldOf(entry), ...theirParts.map(({ words }) => words)].join('\n');
