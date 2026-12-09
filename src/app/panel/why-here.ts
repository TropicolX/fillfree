import { BankEntry } from '../../bank/entry';
import { THE_PAY, withoutPay } from '../../bank/pay';
import type { Hook } from '../../research/hooks';
import type { Answering, Told } from '../../writing/write';
import { listed, sentence, type HowAsks } from './how-you-work';
import type { Tapped } from './TapCard';

export { THE_PAY, withoutPay };

/*
 * Why, at the question (SPEC 4.14: "chips for what drew them … and one optional line"; DESIGN 6):
 * what the tap card asks of "Why do you want to work here?", and its draft, in code. "The pay" is
 * kept for their own tracking and never written into an answer.
 */

/** The company's hooks they ticked, by their words, under this in what was tapped. */
export const HOOKS = 'hooks';

/** "What drew you to it?", each chip with how the draft says it; "I use it" is a sentence of its own. */
const DREW: Readonly<Record<string, string>> = {
  'The product': 'the product',
  'The mission': 'the mission',
  'The people': 'the people',
  Growth: 'the room to grow',
  'The tools': 'the tools',
  Remote: 'working remotely',
};
const I_USE_IT = 'I use it';

/** The chips in the card's order, "The pay" last. */
const CHIPS = [...Object.keys(DREW), I_USE_IT, THE_PAY];

/**
 * The why card's question (DESIGN 6): what drew them, as many as they like, then their own
 * words. Under the chips, before they tap, the card says the pay stays out of the answer, so a
 * draft without it is no surprise, and the pay alone writes nothing.
 */
export function whyAsks(): HowAsks {
  return {
    asks: [
      {
        id: 'drew',
        prompt: 'What drew you to it?',
        choices: CHIPS.map((words) => ({ id: words, words })),
        many: true,
        note: 'The pay stays out of your answer.',
      },
    ],
    lineLabel: 'In your own words (optional)',
  };
}

/**
 * The why draft, in code: what drew them, as one sentence; the company's hooks they ticked, in the
 * card's order, as another ("What stands out to me is…", DESIGN 6), and never one they didn't;
 * "I use it myself." where they said so; then their line. Never the pay. Empty where nothing else
 * was tapped or said. `hooks` is the hooks the card offered.
 */
export function whyDraft(tapped: Tapped, line: string, hooks: readonly Hook[] = []): string {
  const drew = withoutPay(tapped['drew'] ?? []);
  const reasons = drew.flatMap((tap) => {
    const said = DREW[tap];
    return said === undefined ? [] : [said];
  });
  const ticked = tapped[HOOKS] ?? [];
  const standOut = hooks.filter(({ words }) => ticked.includes(words)).map(({ said }) => said);
  const said = [
    reasons.length === 0 ? '' : `What draws me here is ${listed(reasons)}.`,
    standOut.length === 0 ? '' : `What stands out to me is ${listed(standOut)}.`,
    drew.includes(I_USE_IT) ? 'I use it myself.' : '',
    line.trim() === '' ? '' : sentence(line.trim()),
  ];
  return said.filter((each) => each !== '').join(' ');
}

/**
 * What their AI writes the why card's answer from (SPEC 4.14; DESIGN 6): one note on the why shelf,
 * held for this request alone, of what drew them, never the pay, and their line; and the company's
 * hooks they ticked, by their words, in the card's order. A hook they left unticked isn't sent, so
 * the answer can't say it, and the writing request sends no posting (`writeTask`).
 */
export function whyAnswering(
  question: string,
  tapped: Tapped,
  line: string,
  hooks: readonly Hook[] = [],
): Answering {
  const ticked = tapped[HOOKS] ?? [];
  const entry = BankEntry.parse({
    id: 'why-card',
    createdAt: 0,
    updatedAt: 0,
    profileId: null,
    shelf: 'why',
    words: line.trim(),
    taps: withoutPay(tapped['drew'] ?? []),
  }) as Told;
  return {
    question,
    entry,
    ticked: hooks.filter(({ words }) => ticked.includes(words)).map(({ words }) => words),
  };
}
