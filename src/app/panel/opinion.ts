import { sentence, type HowAsks } from './how-you-work';
import type { Tapped } from './TapCard';

/** The view that's none of the options: theirs is in the line. */
export const SOMETHING_ELSE = 'Something else';

const USED = { yes: 'Yes', little: 'A little', not: 'Not yet' } as const;

/** What having used it, or not, makes the draft say first. */
const USED_SAYS: Readonly<Record<string, string>> = {
  [USED.yes]: 'I’ve used it.',
  [USED.little]: 'I’ve used it a little.',
  [USED.not]: 'I haven’t used it yet.',
};

/** What a product of the employer's is called in a question ("our app", "our onboarding flow"). */
const PRODUCT =
  /\bour\s+(?:[a-z-]+\s+)?(apps?|products?|platforms?|tools?|sites?|websites?|services?|software|api|dashboards?|extensions?|features?|flows?|interfaces?)\b/i;

/**
 * Whether a question is about the employer's own product, which they may never have used (SPEC
 * 4.14): "If you could change one thing about our app…", "What would you improve about our
 * onboarding flow?". Only a product: "our hiring process" or "our team culture" is something
 * they'd change, not something they'd have used.
 */
export const aboutTheirProduct = (question: string): boolean => PRODUCT.test(question);

/**
 * The opinion card's questions (SPEC 4.14; DESIGN 6): "Have you used it?" first where the
 * question is about the employer's own product; then "Which is closest?" over the views their AI
 * suggested for it, where it gave some, and "Something else"; then "Why, in a line". With no
 * views to pick from, the line is their view itself ("Your view, in a line"), and with nothing to
 * ask first, it's the whole card.
 */
export function opinionAsks(question: string, views: readonly string[] = []): HowAsks {
  return {
    asks: [
      ...(aboutTheirProduct(question)
        ? [
            {
              id: 'used',
              prompt: 'Have you used it?',
              choices: Object.values(USED).map((words) => ({ id: words, words })),
              many: false,
            },
          ]
        : []),
      ...(views.length === 0
        ? []
        : [
            {
              id: 'view',
              prompt: 'Which is closest?',
              choices: [...views, SOMETHING_ELSE].map((words) => ({ id: words, words })),
              many: false,
            },
          ]),
    ],
    // With views to pick from, the line says why; with none, it's their view itself, and no tap
    // could make a draft, so the card asks for the line alone.
    lineLabel: views.length === 0 ? 'Your view, in a line' : 'Why, in a line',
    ...(views.length === 0 ? { emptyWords: 'Write your view in a line.' } : {}),
  };
}

/**
 * The opinion draft, in code (SPEC 4.14): whether they've used it, where asked, then the view they
 * picked, then their line. fillfree never writes a view they didn't give: with no view picked and
 * no line there's no draft, whatever else was tapped.
 */
export function opinionDraft(tapped: Tapped, line: string): string {
  const view = (tapped['view'] ?? []).find((each) => each !== SOMETHING_ELSE);
  const said = line.trim();
  if (view === undefined && said === '') return '';
  const used = (tapped['used'] ?? [])[0];
  return [
    ...(used === undefined || USED_SAYS[used] === undefined ? [] : [USED_SAYS[used]]),
    ...(view === undefined ? [] : [sentence(view)]),
    ...(said === '' ? [] : [sentence(said)]),
  ].join(' ');
}
