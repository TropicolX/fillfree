import { sentencesOf } from '../writing/tell-tales';

/*
 * An employer asking applicants not to use AI (SPEC 2.4: "When an employer says not to use AI,
 * fillfree warns plainly and lets the person decide"), found in code in the posting's or the
 * form's own sentences, so it's found with no AI at all and nothing is sent to find it. Only a
 * rule for the applicant counts: "Please don't use AI to write your answers", "AI-generated
 * answers will be rejected". A job's work with AI ("experience with AI tools"), or what the
 * employer itself does ("we don't use AI to screen"), doesn't.
 */

/**
 * What a rule calls AI. Not the names of assistants that are also people's names: a posting's
 * "Claude" may be the hiring manager.
 */
const AI = String.raw`(?:AI|A\.I\.|artificial intelligence|gen(?:erative)?[ -]?AI|ChatGPT|GPT(?:-?\d+)?|LLMs?|large language models?|chatbots?|Copilot)`;

/** Where what's called AI ends: not before a letter or a digit, and after "A.I." too. */
const END = String.raw`(?![\p{L}\p{N}])`;

/** Up to three words before what's called AI: "any generative", "tools such as". */
const GAP = String.raw`(?:[\p{L}\p{N}'’-]+\s+){0,3}?`;

/** Not allowed, said of something: "is not permitted", "are strictly prohibited". */
const BANNED = String.raw`(?:is|are)\s+(?:not\s+(?:permitted|allowed|accepted)|(?:strictly\s+)?(?:prohibited|forbidden|banned))(?!\s+to\b)`;

/**
 * What becomes of an answer AI wrote: "will be rejected", "won't be considered". Not "will be
 * considered", which turns nothing down.
 */
const TURNED_DOWN = String.raw`(?:(?:will|may|would)\s+be\s+(?:disqualified|rejected|removed|discarded)|(?:will\s+not|won['’]t|may\s+not|would\s+not|wouldn['’]t)\s+be\s+(?:considered|reviewed|accepted|read))`;

/** Written by AI, as a rule says it: "AI-generated", "written with ChatGPT". */
const BY_AI = String.raw`(?:\bAI[- ](?:generated|written|assisted|produced)|\b(?:generated|written|produced|drafted)\s+(?:by|with|using)\s+${GAP}${AI})`;

/**
 * The ways a rule against AI is said to an applicant, each read in one sentence:
 * - told not to: "Please do not use AI", "When you answer, don't use ChatGPT", at the start of a
 *   sentence or a clause, or after "please", so "We don't use AI" isn't one;
 * - told they mustn't or aren't allowed to: "You must not use AI", "You aren't permitted to use";
 * - asked not to: "We ask that you do not use AI", "We ask applicants not to use";
 * - its use not allowed: "The use of AI tools is not permitted";
 * - what it writes turned down: "AI-generated answers will be rejected", "We'll reject any
 *   answers written with ChatGPT", but not "We won't reject answers written with AI";
 * - without it: "in your own words, without the help of AI";
 * - none of it: "No AI-generated answers, please", but not "No AI experience needed".
 */
const RULES: readonly RegExp[] = [
  String.raw`(?:^|[,;:]\s*|\bplease\s+|\bkindly\s+)(?:please\s+)?(?:do\s+not|don['’]t|never|refrain\s+from|avoid)\s+(?:the\s+)?(?:use|using|rely(?:ing)?\s+on)\s+(?:of\s+)?${GAP}${AI}${END}`,
  String.raw`\byou\s+(?:must\s*not|mustn['’]t|should\s*not|shouldn['’]t|may\s+not|can\s*not|can['’]t)\s+(?:use|rely\s+on)\s+${GAP}${AI}${END}`,
  String.raw`\byou(?:['’]re|\s+are)\s+not\s+(?:allowed|permitted)\s+to\s+use\s+${GAP}${AI}${END}`,
  String.raw`\b(?:ask|request|require)s?\s+(?:that\s+)?(?:you|candidates|applicants|all\s+(?:candidates|applicants))\s+(?:do\s+not|not\s+to|not)\s+(?:use|rely\s+on)\s+${GAP}${AI}${END}`,
  String.raw`\b(?:use\s+of|using)\s+${GAP}${AI}${END}[^.!?]*?\b${BANNED}`,
  String.raw`(?:${BY_AI}|\b${AI})(?:[- ]?(?:tools?|content|answers?|responses?|applications?|submissions?))?\s+${BANNED}`,
  String.raw`${BY_AI}[^.!?]{0,80}?\b${TURNED_DOWN}`,
  String.raw`(?<!\b(?:not|never|won['’]t|wouldn['’]t|don['’]t|doesn['’]t|cannot|can['’]t)\s+)\b(?:reject|disqualify|discard|not\s+consider)\s+(?:any\s+)?(?:applications?|answers?|responses?|submissions?|cover\s+letters?)\s+(?:that\s+(?:use|were\s+written\s+with)\s+${GAP}${AI}${END}|${BY_AI})`,
  String.raw`\bwithout\s+(?:the\s+)?(?:(?:use|help|assistance|aid)\s+of|using)\s+${GAP}${AI}${END}`,
  String.raw`^no\s+(?:use\s+of\s+${GAP}${AI}${END}|AI[- ](?:generated|written|assisted)\b|AI(?:\s+tools?)?,?\s+please\b)`,
].map((rule) => new RegExp(rule, 'iu'));

/**
 * The sentence in a posting's or a form's lines that asks applicants not to use AI, as it's
 * written there, for the panel to quote; nothing where none does.
 */
export function noAiAsked(lines: readonly string[]): string | undefined {
  for (const line of lines) {
    // "A.I." keeps its stops from ending a sentence; masked at the same length, each sentence's
    // place in the line holds, and its words are taken as written.
    for (const { start, end } of sentencesOf(line.replace(/\bA\.I\./giu, 'A_I_'))) {
      const words = line.slice(start, end);
      if (RULES.some((rule) => rule.test(words))) return words;
    }
  }
  return undefined;
}
