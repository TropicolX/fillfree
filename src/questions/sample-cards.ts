/*
 * What each made-up person answers on the cards the side panel shows for the set's
 * why and opinion questions (SPEC 4.14; DESIGN 6), for their drafts to be written from as the panel
 * writes them (`sample-card-drafting.ts`). Every tap, line and box is made up, in each person's
 * voice: a line is what they'd type on the card, and may be left empty, as the card lets them.
 */

/**
 * The why card at one question: what drew them, as the card's chips say it, their line, and what
 * they write in each box the card shows for a part of the question what drew them can't answer,
 * in the card's order.
 */
export interface OnWhy {
  readonly drew: readonly string[];
  readonly line: string;
  readonly boxes?: readonly string[];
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
        boxes: [
          'My diploma’s in logistics. I’ve led the night shift for three years, so I know how a plan holds up on the floor.',
        ],
      },
      {
        drew: ['Growth', 'The tools'],
        line: '',
        boxes: [
          'Our scanners went down for two nights in a month we’d promised no missed trailers. I went back to paper lists. We still didn’t miss one.',
        ],
      },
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
        boxes: [
          'My degree is in graphic design, which doesn’t sound much like ferries, but most of what we do at Lumen Ledger is untangling messy processes into screens people can follow without calling anyone.',
        ],
      },
      {
        drew: ['The product', 'Remote'],
        line: '',
        boxes: [
          'Getting three products onto one set of color tokens, when every team had its own idea of blue and nobody wanted to hold up a release while we sorted it out.',
        ],
      },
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
        boxes: [
          'My doctorate was on evaluation methods. At Tarnwell Labs I standardised one evaluation suite across four research teams, which taught me to make a measure hold up outside the laboratory.',
        ],
      },
      {
        drew: ['The mission', 'The product'],
        line: 'I value work in which the evidence decides.',
        boxes: [
          'Reducing the compute cost of our training runs by a fifth. Each team accepted a change only once I had shown that their results did not suffer.',
        ],
      },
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
      {
        drew: ['Growth'],
        line: '',
        boxes: [
          'I studied business administration, and in games we plan everything from the numbers, like our launch in Mexico.',
        ],
      },
      {
        drew: ['The product', 'Growth'],
        line: 'Me gusta trabajar con datos claros y pruebas pequeñas.',
        boxes: [
          'Cuando el costo por instalación se duplicó en dos meses, juntamos a marketing, producto y datos, y en seis semanas lo bajamos un 40%.',
        ],
      },
    ],
    opinion: { pick: 0, line: 'it is fun and people share it with their friends' },
  },
};
