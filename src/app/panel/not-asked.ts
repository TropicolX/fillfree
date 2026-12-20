import type { CaptureKind } from './capture';

/**
 * The way to stop a kind of question, in its capture card's menu (DESIGN 7, "One way past a
 * capture card"): the kind named in the person's words, as Settings lists it. The story card's
 * stops every story question, not only ones like the question shown.
 */
export const NOT_ASKED: Readonly<Record<CaptureKind, string>> = {
  'a-time-when': 'Don’t ask me for stories again',
  'how-you-work': 'Don’t ask me how I work again',
  'about-you': 'Don’t ask me about myself again',
  opinion: 'Don’t ask me what I think again',
  'skill-check': 'Don’t ask me how well I know a skill again',
  why: 'Don’t ask me why I want a job again',
};
