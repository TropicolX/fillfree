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
  /(?<!\p{L})(?:made (?:\p{L}+ ){0,3}(?:mistake|error|mess)|(?:messed|screwed|slipped) up)(?!\p{L})/iu;
/** The mistake itself: the first thing they did, or didn't. */
const WENT_WRONG = theyDid(
  String.raw`(?:${DONE}|(?:forgot|missed|lost|broke|left|misread|misheard)(?!\p{L}))`,
  '(?:I|we)(?:’d|’ve)?',
);
/** That something had gone wrong, without which there's nothing yet to put right. */
const SAYS_WRONG =
  /(?<!\p{L})(?:wrong|mistake|accident|forgot|missed|lost|broke|misread|misheard|left (?:it|the|a|my|our)|instead|too|late|badly|went down|failed|never)(?!\p{L})|n’t(?!\p{L})/iu;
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

/** What their words go on to say after the first thing they did, where they say one. */
function afterDoing(said: string): string | undefined {
  const did = THEY_DID.exec(said);
  return did === null ? undefined : said.slice(did.index + did[0].length);
}

/**
 * The same in a story of a mistake, where what they did is what they did about it: after the
 * mistake itself, which is the first thing they did, and after they've said something went wrong.
 */
function afterPuttingRight(said: string): string | undefined {
  const told = said.replace(NAMED, 'was');
  const mistake = WENT_WRONG.exec(told);
  if (mistake === null) return undefined;
  const from = mistake.index + mistake[0].length;
  const did = PUT_RIGHT.exec(told.slice(from));
  if (did === null) return undefined;
  const end = from + did.index + did[0].length;
  return SAYS_WRONG.test(told.slice(0, end)) ? told.slice(end) : undefined;
}

/**
 * Which of what they did and how it ended their words for what was going on tell too, for the kind
 * of story they're telling.
 */
export function toldBesides(words: string, kind: StoryKind): readonly ('did' | 'ended')[] {
  const said = words.replaceAll('\x27', '’');
  const after = kind === 'mistake' ? afterPuttingRight(said) : afterDoing(said);
  // An ending comes after what they did about it: "the tests weren’t finished" is how it stood.
  if (after === undefined) return [];
  return saysItEnded(after) ? ['did', 'ended'] : ['did'];
}

/** Whether their words for what they did say how it ended too. */
export function saysItEnded(words: string): boolean {
  const said = words.replaceAll('\x27', '’');
  const last = /(?<=[.!?]\s+)[^.!?]+[.!?]?\s*$/u.exec(said)?.[0] ?? '';
  return IT_ENDED.test(said) || (CAME_OF_IT.test(last) && !NOT_SO.test(last));
}
