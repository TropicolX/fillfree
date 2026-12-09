/*
 * What each made-up person answers on the cards the side panel shows for the set's
 * why and opinion questions (SPEC 4.14; DESIGN 6), for their drafts to be written from as the panel
 * writes them (`sample-card-drafting.ts`). Every tap and line is made up, in each person's voice: a
 * line is what they'd type on the card, and may be left empty, as the card lets them.
 */

/** The why card at one question: what drew them, as the card's chips say it, and their line. */
export interface OnWhy {
  readonly drew: readonly string[];
  readonly line: string;
}

/** What one person answers on the cards. */
export interface OnTheCards {
  /** The why card at each of the set's why questions, in the set's order. */
  readonly why: readonly [OnWhy, OnWhy, OnWhy, OnWhy];
  /**
   * The opinion card: the view they pick, by its place among those their AI offers, or none for
   * "Something else", and their line.
   */
  readonly opinion: { readonly pick: number | undefined; readonly line: string };
}

export const ON_THE_CARDS: Readonly<Record<string, OnTheCards>> = {
  Nell: {
    why: [
      { drew: ['Growth', 'The people'], line: 'I want to learn the planning side properly.' },
      { drew: ['The people'], line: 'A small team where everyone knows the plan suits me.' },
      {
        drew: ['Growth'],
        line: 'I’ve run the floor. Now I want to see how the routes get planned.',
      },
      { drew: ['Growth', 'The tools'], line: '' },
    ],
    opinion: { pick: 0, line: 'I’d rather show the real work than post about it.' },
  },
  Dana: {
    why: [
      {
        drew: ['The product', 'The people'],
        line: 'I’d love to work somewhere designers and engineers actually sit together and ship every week.',
      },
      {
        drew: ['The mission', 'I use it'],
        line: 'Your tools are honestly the thing I end up recommending to every team I work with.',
      },
      {
        drew: ['Growth'],
        line: 'I’m curious about the operations side, and an internship feels like a pretty honest way to learn it.',
      },
      { drew: ['The product', 'Remote'], line: '' },
    ],
    opinion: {
      pick: 1,
      line: 'mostly because it makes people actually stop scrolling and try something',
    },
  },
  Ines: {
    why: [
      {
        drew: ['The mission'],
        line: 'I would like my work on evaluation to inform decisions that matter beyond a benchmark.',
      },
      {
        drew: ['The people', 'Growth'],
        line: 'I am looking for colleagues who review one another’s work rigorously.',
      },
      {
        drew: ['Growth'],
        line: 'The internship would allow me to apply my research methods to operational problems.',
      },
      { drew: ['The mission', 'The product'], line: 'I value work in which the evidence decides.' },
    ],
    opinion: {
      pick: undefined,
      line: 'I am following the debate on how language models should cite their sources.',
    },
  },
  Tomás: {
    why: [
      {
        drew: ['Growth', 'The product'],
        line: 'I want to work on a product that people use every day.',
      },
      { drew: ['The people', 'Remote'], line: 'I like small teams where we test ideas fast.' },
      { drew: ['Growth'], line: '' },
      {
        drew: ['The product', 'Growth'],
        line: 'Me gusta trabajar con datos claros y pruebas pequeñas.',
      },
    ],
    opinion: { pick: 0, line: 'it is fun and people share it with their friends' },
  },
};
