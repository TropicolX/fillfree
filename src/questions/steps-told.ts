import type { StoryKind } from './themes';

/*
 * What a person's own words tell besides the step they're said at (SPEC 4.14, "Taps first, and the
 * answer straight after"): what they did, and how it ended. A step told already isn't asked, so
 * this is stricter than the nudges of `gaps.ts`, which a "my" or a "finished" is enough for: where
 * they don't say it plainly, they're asked, and can skip. It reads English alone.
 */

const DID =
  'rang|sent|wrote|met|sat|made|took|went|told|said|gave|stayed|stood|spoke|ran|built|rebuilt|rewrote|redid|did|drew|led|let|put|taught|found|chose|sold|bought|brought|paid|kept|caught|held|cut|set|stuck';
/** In "-ed" too, and how things stood or how they felt: nothing they did about it. */
const STOOD =
  'want|need|lik|lov|hat|hop|wish|believ|seem|look|work|us|disagre|notic|realis|realiz|expect|own|shar|liv|join|start|happen|manag|car|assum|doubt|preferr|report|miss|plann|struggl|worri|panick|fear|tir|stress|scar|learn';
const DONE = String.raw`(?:${DID}|(?!(?:${STOOD})ed(?!\p{L}))\p{L}{2,}ed)(?!\p{L})`;
const ADVERB = String.raw`(?:(?:\p{L}+ly|also|just|then|even|both|all|still) )?`;

/** "I rang him", "we quickly swapped", and "I was worried and rang him". */
const theyDid = (done: string, who = '(?:I|we)') =>
  new RegExp(
    String.raw`(?<!\p{L})${who} (?:${ADVERB}|(?:(?!(?:who|which|that|when|because|and|but|so)(?!\p{L}))[\p{L}\p{N}’-]+ ){1,8}(?:and|but|so|then) (?:then )?${ADVERB})${done}`,
    'iu',
  );
const THEY_DID = theyDid(DONE);

/** That there was a mistake, and not what it was: "I made a mistake in my first month." */
const NAMED =
  /(?<!\p{L})(?:made (?:\p{L}+ ){0,3}(?:mistake|error|mess)|(?:messed|screwed|slipped) up|got (?:it|this|something) wrong)(?!\p{L})/iu;
/** The mistake itself: the first thing they did, or didn't. */
const WENT_WRONG = theyDid(
  String.raw`(?:${DONE}|(?:forgot|missed|lost|broke|left|misread|misheard)(?!\p{L}))`,
  '(?:I|we)(?:’d|’ve)?',
);
/** Where a story of a mistake goes on to what they did about it. */
const WENT_ON = /[.!?;]|(?<!\p{L})(?:so|but|then)(?!\p{L})/iu;
/**
 * What somebody does about a mistake: puts it right, or tells someone it touches. Any other thing
 * they did may be the mistake still, as in "I ran the night rota. I booked the wrong day."
 */
const PUT_RIGHT = theyDid(
  String.raw`(?:(?:told|rang|called|phoned|emailed|messaged|asked|warned|let|wrote to|spoke to|went to) (?:my|our|them|him|her|both|every|everyone|everybody|the(?! whole))|owned up|apologi[sz]ed|explained|admitted|fixed|restored|corrected|replaced|refunded|swapped|sorted|repaired|reverted|rolled|cleaned|undid|redid|rewrote|rebuilt|resent|went back|(?:put|took) (?:it|them|that|things)|sent (?:(?:them|him|her|out|round) )?(?:a|the) (?:new|right|correct|short))(?!\p{L})(?![^.!?,;]* (?:(?:a|the) wrong|by (?:mistake|accident))(?!\p{L}))`,
);

const SOMEBODY = String.raw`(?:it|we|they|he|she|this|that|both|all of it|every(?:one|body|thing)|no(?:body| one|thing)|(?:the|our|my|his|her|their) \p{L}+)`;
const CAME_OUT = String.raw`(?:shipped|launched|delivered|finished|worked|held|sailed|made it|hit|won|lost|passed|failed|doubled|halved|saved|agreed|apologi[sz]ed|thanked|came (?:back|round|right)|went (?:live|out|ok|okay|fine|well|great|badly|wrong|smoothly|ahead|later|down|up|with)|got (?:done|sorted|fixed|through|there)|ran (?:ok|okay|fine|well|smoothly|on time|late)|(?:was|were) (?:ok|okay|fine|right|happy|pleased|sorted|fixed|done|ready|late|on time)|didn’t (?:work|help|happen|go)|never)`;

/** How it ended, by a word that says so, or a clause of its own that says what came of it. */
const IT_ENDED = new RegExp(
  [
    // "Eventually I rang him" is still what they did.
    String.raw`(?<!\p{L})(?:in the end|eventually|finally|since then)(?!\p{L}|,? I(?!\p{L}))`,
    String.raw`(?<!\p{L})now,? (?:I (?:always|never|check|make|ask)|(?:we|it|they|every\p{L}+) (?!had|was|were|need|want))`,
    String.raw`(?<!\p{L})(?:ended up|I(?:’ve)? (?:learned|learnt|shipped|launched|delivered|finished|passed|won|made it))(?!\p{L})`,
    String.raw`(?:[.!?,;:–—]|(?<!\p{L})(?:and|but|so|then|until|till))\s+${SOMEBODY} (?:(?:all|both|still|then|only|just|nearly|almost) )?${CAME_OUT}(?!\p{L})`,
  ].join('|'),
  'iu',
);

/** What came of it, in a sentence that ends a story: "New starters made far fewer mistakes." */
const CAME_OF_IT =
  /(?<!\p{L})(?:now|ended|on time|fewer|less|faster|quicker|easier|better|saves|saved|dropped|fell|halved|doubled)(?!\p{L})/iu;
const NOT_SO = /(?:n’t|(?<!\p{L})(?:not|never|if|unless|would))(?!\p{L})/iu;

/** What a story of a mistake says after the mistake, as that's no part of what they did about it. */
function afterTheMistake(said: string): string {
  const told = said.replace(NAMED, 'was');
  const wrong = WENT_WRONG.exec(told);
  if (wrong === null) return '';
  const rest = told.slice(wrong.index + wrong[0].length);
  const on = WENT_ON.exec(rest);
  return on === null ? '' : rest.slice(on.index);
}

/**
 * Which of what they did and how it ended their words for what was going on tell too, for the kind
 * of story they're telling.
 */
export function toldBesides(words: string, kind: StoryKind): readonly ('did' | 'ended')[] {
  const all = words.replaceAll('\x27', '’');
  const isMistake = kind === 'mistake';
  const said = isMistake ? afterTheMistake(all) : all;
  const did = (isMistake ? PUT_RIGHT : THEY_DID).exec(said);
  // An ending comes after what they did about it: "the tests weren’t finished" is how it stood.
  if (did === null) return [];
  return saysItEnded(said.slice(did.index + did[0].length)) ? ['did', 'ended'] : ['did'];
}

/** Whether their words for what they did say how it ended too. */
export function saysItEnded(words: string): boolean {
  const said = words.replaceAll('\x27', '’');
  const last = /(?<=[.!?]\s+)[^.!?]+[.!?]?\s*$/u.exec(said)?.[0] ?? '';
  return IT_ENDED.test(said) || (CAME_OF_IT.test(last) && !NOT_SO.test(last));
}
