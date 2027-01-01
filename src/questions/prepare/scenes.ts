/*
 * Which kind of thing that happened a question's second step asks for. Code picks it, so that the
 * answers on one form aren't all told the same way: something broke, they found it, they fixed it.
 */

export const SCENES = {
  decision:
    'a choice between two ways of doing it: what the other way was, why they went with theirs, and what it cost or what they still aren’t sure of',
  wrong:
    'something that kept going wrong: how it showed up, what it turned out to be, what they did',
  changed:
    'something they used to do another way: what that was like, what made them stop, what they do now',
  person:
    'one person they helped or worked it out with: what that person was stuck on, what they did, and how it fitted round their own work',
} as const;

export type SceneKind = keyof typeof SCENES;

/** Asking how they are with somebody: a question about people is answered with one of them. */
const ABOUT_PEOPLE =
  /\b(?:mentor|coach|onboard|motivat|delegat|junior|newly qualified|new starter|student|colleague|co-?worker|team ?mate|stakeholder|customer|client(?![- ]?(?:side|librar))|patient|parents?\b(?! (?:component|class|node|element|process))|pupil|guest|relatives?\b(?! to\b)|famil(?:y|ies)\b|someone|somebody|people)/i;

const IN_TURN = ['decision', 'wrong', 'changed'] as const satisfies readonly SceneKind[];

/** The kind of scene to ask for at a question, by where it comes among the form's. */
export const sceneFor = (question: string, at: number): SceneKind =>
  ABOUT_PEOPLE.test(question) ? 'person' : (IN_TURN[at % IN_TURN.length] ?? 'wrong');
