import { BankEntry } from '../../bank/entry';
import { THE_PAY, withoutPay } from '../../bank/pay';
import { kindFromWording } from '../../questions/kinds';
import { answerLanguage } from '../../questions/language';
import { partsOf } from '../../questions/parts';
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
 * draft without it is no surprise, and the pay alone writes nothing. The chips `drew` names, as
 * they tapped them saving the job, are picked as it opens, and the line under them says so.
 */
export function whyAsks(drew: readonly string[] = []): HowAsks {
  const picked = CHIPS.filter((chip) => drew.includes(chip));
  return {
    asks: [
      {
        id: 'drew',
        prompt: 'What drew you to it?',
        choices: CHIPS.map((words) => ({ id: words, words })),
        many: true,
        // The card's question asks it already, unless it asks something else too.
        restates: true,
        // Where chips come picked, it says from where, as a skill check's span does.
        note:
          picked.length === 0
            ? 'The pay stays out of your answer.'
            : 'Tapped as you saved the job. The pay stays out of your answer.',
        ...(picked.length === 0 ? {} : { picked }),
      },
    ],
    lineLabel: 'In your own words (optional)',
  };
}

/** A why question's parts (DESIGN 6, "A part what drew them can't answer"). */
export interface WhyParts {
  /** Every part, in the question's order, as `partsOf` splits it for the answer's request. */
  readonly all: readonly string[];
  /** Those what drew them answers: the parts code reads as a why, or the first where it reads none. */
  readonly drew: readonly string[];
}

/** A why question's parts, as the request that writes its answer splits them (`askedOf`). */
export function whyParts(question: string): WhyParts {
  const all = partsOf(question, answerLanguage(question));
  const why = all.filter((part) => kindFromWording(part) === 'why');
  return { all, drew: why.length > 0 ? why : all.slice(0, 1) };
}

/** The parts what drew them can't answer, in the question's order: each a box on the card. */
export const boxesOf = ({ all, drew }: WhyParts): string[] =>
  all.filter((part) => !drew.includes(part));

/** What they said in each box, by its part. */
export type PartWords = Readonly<Record<string, string>>;

/** Whether the why card gives a draft anything for why: a chip but the pay, a hook, or their line. */
const saysWhy = (tapped: Tapped, line: string) =>
  withoutPay(tapped['drew'] ?? []).length > 0 ||
  (tapped[HOOKS] ?? []).length > 0 ||
  line.trim() !== '';

/**
 * The parts nothing of theirs answers, in the question's order: a box left empty, and what drew
 * them where nothing was tapped, ticked or written for it. Never all of them, as then nothing is
 * written.
 */
function leftOf(parts: WhyParts, tapped: Tapped, line: string, said: PartWords): string[] {
  const why = saysWhy(tapped, line);
  const left = parts.all.filter((part) =>
    parts.drew.includes(part) ? !why : (said[part] ?? '').trim() === '',
  );
  return left.length === parts.all.length ? [] : left;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/**
 * What the draft's card says of the parts it leaves for them (DESIGN 6): "The second part is left
 * for you to add.", or empty where it leaves none.
 */
export function leftLine(parts: WhyParts, tapped: Tapped, line: string, said: PartWords): string {
  const left = leftOf(parts, tapped, line, said).map(
    (part) => ORDINALS[parts.all.indexOf(part)] ?? 'another',
  );
  if (left.length === 0) return '';
  return left.length === 1
    ? `The ${left[0] ?? ''} part is left for you to add.`
    : `The ${listed(left)} parts are left for you to add.`;
}

/**
 * The why draft, in code: what drew them, as one sentence; the company's hooks they ticked, in the
 * card's order, as another ("What stands out to me is…", DESIGN 6), and never one they didn't;
 * "I use it myself." where they said so; then their line. Never the pay. Empty where nothing else
 * was tapped or said. `hooks` is the hooks the card offered. Where the question has `parts` what
 * drew them can't answer, what they said for each is a passage of its own, in the question's order.
 */
export function whyDraft(
  tapped: Tapped,
  line: string,
  hooks: readonly Hook[] = [],
  said: PartWords = {},
  parts?: WhyParts,
): string {
  const why = whyPassage(tapped, line, hooks);
  if (parts === undefined) return why;
  const passages: string[] = [];
  let drawn = false;
  for (const part of parts.all) {
    if (parts.drew.includes(part)) {
      if (!drawn && why !== '') passages.push(why);
      drawn = true;
    } else if ((said[part] ?? '').trim() !== '') {
      passages.push(sentence((said[part] ?? '').trim()));
    }
  }
  return passages.join('\n\n');
}

/** What drew them, the hooks they ticked, "I use it myself." and their line, as one passage. */
function whyPassage(tapped: Tapped, line: string, hooks: readonly Hook[]): string {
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
 * the answer can't say it, and the writing request sends no posting (`writeTask`). What they `said`
 * for a part what drew them can't answer is written into that part alone, and a part with nothing
 * of theirs is left to them.
 */
export function whyAnswering(
  question: string,
  tapped: Tapped,
  line: string,
  hooks: readonly Hook[] = [],
  said: PartWords = {},
): Answering {
  const parts = whyParts(question);
  const theirParts = boxesOf(parts).flatMap((part) => {
    const words = (said[part] ?? '').trim();
    return words === '' ? [] : [{ part, words }];
  });
  const leftToThem = leftOf(parts, tapped, line, said);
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
    ...(theirParts.length === 0 ? {} : { theirParts }),
    ...(leftToThem.length === 0 ? {} : { leftToThem }),
  };
}
