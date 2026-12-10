import { opinionDraft, SOMETHING_ELSE } from '../app/panel/opinion';
import { boxesOf, whyAnswering, whyParts } from '../app/panel/why-here';
import { writeAnswer, type Checked } from '../writing/checked';
import type { Ask } from '../writing/rewrite';
import { voiceFor, voiceLines } from '../writing/voice';
import type { Answering } from '../writing/write';
import { ON_THE_CARDS, type OnTheCards, type OnWhy } from './sample-cards';
import type { MadeUpPerson } from './made-up-people';
import { SAMPLE_QUESTIONS, type SampleQuestion } from './sample-set';
import { viewsFor } from './views';

/*
 * The set's why and opinion questions drafted for each made-up person through the
 * cards the side panel shows for them (SPEC 4.14; DESIGN 6), from what they answer there
 * (`sample-cards.ts`). The why card's draft is written on their AI, as `noting` writes it; the
 * opinion card asks their AI for views and writes its draft in code from the one they pick. The
 * set's skill checks get no card that drafts: a knowledge test is theirs (SPEC 2.4), the card
 * asks a level only of a skill it can name, and two are lists, answered by a choice.
 */

/** The set's why questions, each asked in a box for words. */
export const WHY_QUESTIONS: readonly SampleQuestion[] = SAMPLE_QUESTIONS.filter(
  ({ field, kind }) => kind === 'why' && (field === 'text' || field === 'longText'),
);

/** The set's opinion question. */
export const OPINION_QUESTION: SampleQuestion | undefined = SAMPLE_QUESTIONS.find(
  ({ field, kind }) => kind === 'opinion' && (field === 'text' || field === 'longText'),
);

/** A why question's draft from the card: checked, or nothing where the request failed. */
export interface WhyDrafted {
  readonly question: SampleQuestion;
  readonly checked: Checked | undefined;
  /** What it was written from, as the request was asked. */
  readonly answering: Answering;
}

/** The opinion question's card: the views it offered, and the draft from what they picked. */
export interface OpinionDrafted {
  readonly question: SampleQuestion;
  readonly views: readonly string[];
  readonly words: string;
  /** What they wrote on the card themselves: their line, not a view their AI offered. */
  readonly line: string;
}

/** What they answer on the cards, by their name. */
const cardsOf = ({ name }: MadeUpPerson): OnTheCards => {
  const cards = ON_THE_CARDS[name];
  if (cards === undefined) throw new Error(`${name} answers no cards.`);
  return cards;
};

/** What they write in each box the why card shows at a question, by the box's part. */
function boxesSaid(asked: string, { boxes = [] }: OnWhy): Record<string, string> {
  const parts = boxesOf(whyParts(asked));
  if (boxes.length !== parts.length) {
    throw new Error(`The card at ${asked} shows ${parts.length} boxes, not ${boxes.length}.`);
  }
  return Object.fromEntries(parts.map((part, at) => [part, boxes[at] ?? '']));
}

/**
 * Each why question's draft for them, as the why card writes it on their AI: from what drew them,
 * never the pay, their line, and what they wrote in each box for a part what drew them can't
 * answer, written their way and polished. No hooks are ticked, as the set keeps no postings to
 * find them in.
 */
export async function whyDrafted(person: MadeUpPerson, ask: Ask): Promise<WhyDrafted[]> {
  const voice = voiceLines(voiceFor(person.profile, person.bank));
  const drafted: WhyDrafted[] = [];
  for (const [at, question] of WHY_QUESTIONS.entries()) {
    const card = cardsOf(person).why[at];
    if (card === undefined) throw new Error(`${person.name} has no why card for ${question.asked}`);
    const answering: Answering = {
      ...whyAnswering(
        question.asked,
        { drew: card.drew },
        card.line,
        [],
        boxesSaid(question.asked, card),
      ),
      ...(question.hint === undefined ? {} : { hint: question.hint }),
      polish: 'polish',
      ...(voice.length === 0 ? {} : { voice }),
    };
    drafted.push({ question, checked: await writeAnswer(answering, ask), answering });
  }
  return drafted;
}

/** The opinion question's card for them: their AI's views, and the draft from the one they pick. */
export async function opinionDrafted(person: MadeUpPerson, ask: Ask): Promise<OpinionDrafted> {
  if (OPINION_QUESTION === undefined) throw new Error('The set has no opinion question.');
  const views = await viewsFor(OPINION_QUESTION.asked, ask);
  const { pick, line } = cardsOf(person).opinion;
  const view = pick === undefined ? SOMETHING_ELSE : views[pick];
  const words = opinionDraft(view === undefined ? {} : { view: [view] }, line);
  return { question: OPINION_QUESTION, views, words, line };
}
