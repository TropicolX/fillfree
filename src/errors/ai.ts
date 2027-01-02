import type { ErrorEntry } from './errors';

/** The names an AI's failure is said with: the AI's, where it is, and how long to wait. */
export interface AiNames {
  /** "Gemini", "Work key", "Your local model server". */
  name: string;
  /** "Ollama at localhost:11434" for a server on a host, else the name. */
  where: string;
  /**
   * "26 seconds", "about 3 minutes", or "a minute" where the AI didn't say; for a limit that ends
   * at a time of day, the time: "01:00".
   */
  wait: string;
  /** The sites the browser asks about before fillfree talks to the AI: "api.openai.com". */
  sites: string;
}

/**
 * A failure of the person's AI (E2), or of what fillfree needs to reach it: what happened, as
 * `title`, and what to do, as `body`, each said with the names in it. A code is one cause: where
 * it's said may change what to do (Settings' own advice in place of "in settings"), never what
 * happened.
 */
export interface AiErrorEntry extends Pick<ErrorEntry, 'code' | 'cause'> {
  readonly title: (names: AiNames) => string;
  readonly body: (names: AiNames) => string;
}

/** The AI's failures, in fillfree's voice (DESIGN.md section 4), with OpenAI's labels as OpenAI words them. */
export const AI_ERRORS = {
  planNotEligible: {
    code: 'E201',
    cause: 'The ChatGPT account signed in has no plan that apps can use.',
    title: () => 'This ChatGPT account can’t use its plan here',
    body: () =>
      'ChatGPT Plus and Pro plans can run apps like fillfree. You can connect another provider in settings.',
  },
  signInEnded: {
    code: 'E202',
    cause: 'The ChatGPT sign-in was refused: it ended or was revoked.',
    title: () => 'Your ChatGPT sign-in has ended',
    body: () => 'Sign in again to keep using your ChatGPT plan in fillfree.',
  },
  keyRefused: {
    code: 'E203',
    cause: 'The AI refused the key.',
    title: ({ name }) => `${name} didn’t accept the key`,
    body: () => 'Check that the whole key was copied, then paste it again in settings.',
  },
  slowDown: {
    code: 'E204',
    cause: 'The AI asked for fewer requests at a time (a rate limit).',
    title: ({ name }) => `${name} asked fillfree to slow down`,
    body: ({ wait }) => `It only takes so many requests at a time. Try again in ${wait}.`,
  },
  usageLimit: {
    code: 'E205',
    cause: 'The ChatGPT plan reached its usage limit.',
    title: () => 'You’ve reached your ChatGPT usage limit',
    body: () =>
      'You can see when it resets, or change how much fillfree may use, in your ChatGPT settings.',
  },
  dailyLimit: {
    code: 'E206',
    cause: 'Gemini’s free daily quota was used up.',
    title: () => 'Gemini’s daily limit is used up',
    // Google: "Requests per day (RPD) quotas reset at midnight Pacific time."
    body: () =>
      'It resets at midnight Pacific time. Until then you can switch to another provider in settings.',
  },
  noCredit: {
    code: 'E207',
    cause: 'The AI’s account has no credit or quota left.',
    title: ({ name }) => `${name} has no credit left`,
    body: ({ name }) => `Add credit with ${name}, or switch to another provider in settings.`,
  },
  busy: {
    code: 'E208',
    cause: 'The AI said it was overloaded.',
    title: ({ name }) => `${name} is busy right now`,
    body: ({ name }) => `This is on ${name}’s side. Try again in a few minutes.`,
  },
  serverUnreached: {
    code: 'E209',
    cause: 'A model server on the person’s own machine or network couldn’t be reached.',
    title: ({ where }) => `fillfree couldn’t reach ${where}`,
    body: ({ name }) => `Check that ${name} is running, then try again.`,
  },
  unreached: {
    code: 'E210',
    cause: 'The AI’s servers couldn’t be reached over the internet.',
    title: ({ name }) => `fillfree couldn’t reach ${name}`,
    body: () => 'Check your internet connection, then try again.',
  },
  tooLong: {
    code: 'E211',
    cause: 'A long request ran past its time limit.',
    title: ({ name }) => `${name} took too long to answer`,
    body: () => 'Try again. Long documents can take a while on slower models.',
  },
  cantHandle: {
    code: 'E212',
    cause: 'The AI turned the request down as one it can’t take (a bad request).',
    title: ({ name }) => `${name} couldn’t handle that request`,
    body: () => 'Try again, or pick another model in settings.',
  },
  noSuchModel: {
    code: 'E213',
    cause: 'The AI has no model by the name fillfree asked for.',
    title: ({ name }) => `${name} doesn’t have that model`,
    body: () => 'Pick another model in settings.',
  },
  declined: {
    code: 'E214',
    cause: 'The AI’s safety rules refused the request.',
    title: ({ name }) => `${name} declined this request`,
    body: () => 'Its safety rules stopped it. Try different wording, or another provider.',
  },
  wrongShape: {
    code: 'E215',
    cause: 'The AI’s answer wasn’t in the shape fillfree asked for.',
    title: ({ name }) => `${name}’s answer came back in the wrong shape`,
    body: () => 'Try again. If it keeps happening, a stronger model will do better.',
  },
  tooLarge: {
    code: 'E216',
    cause: 'The request was more than the model can read at once.',
    title: ({ name }) => `That’s more than ${name} can read at once`,
    body: () => 'Try a shorter document, or a provider that reads more at once, such as Gemini.',
  },
  chromeAiUnavailable: {
    code: 'E217',
    cause: 'Chrome’s built-in AI isn’t available in this browser or on this computer.',
    title: () => 'Chrome’s built-in AI isn’t available here',
    body: () =>
      'It needs a recent Chrome on a supported computer, with the model downloaded. fillfree can use another provider instead.',
  },
  unavailable: {
    code: 'E218',
    cause: 'The AI said it isn’t available.',
    title: ({ name }) => `${name} isn’t available`,
    body: () => 'Connect another provider in settings.',
  },
  noAnswerInAMinute: {
    code: 'E219',
    cause: 'A small request from Settings got no answer within its minute.',
    title: ({ name }) => `${name} didn’t answer within a minute`,
    body: () => 'Try again in a moment.',
  },
  aiResumeRead: {
    code: 'E221',
    cause: 'The AI connected during setup couldn’t read the resume for what fillfree missed.',
    title: () => 'Your AI couldn’t read your resume this time',
    body: () => 'fillfree will try again later.',
  },
  signInUnfinished: {
    code: 'E222',
    cause:
      'Signing in to the AI’s company, to connect a ChatGPT plan or OpenRouter, didn’t finish, for a reason other than the person stopping it.',
    title: () => 'The sign-in didn’t finish',
    body: ({ name }) => `Try again. If it keeps happening, ${name} may be having trouble.`,
  },
  madeKeyRefused: {
    code: 'E223',
    cause: 'OpenRouter refused the key its own sign-in had just made.',
    title: ({ name }) => `${name} turned down the key it just made`,
    body: () => 'Try again.',
  },
  signInExpired: {
    code: 'E224',
    cause: 'A sign-in to connect OpenRouter ran out of time before it came back.',
    title: () => 'That sign-in ran out before it finished',
    body: () => 'Try again.',
  },
  noFreeModels: {
    code: 'E225',
    cause: 'The OpenRouter account signed in to offered no free model fillfree can use.',
    title: ({ name }) => `Your ${name} account has no free models fillfree can use`,
    body: () => 'Its privacy settings may be holding them back.',
  },
  freeRequestsUsed: {
    code: 'E226',
    cause: 'The day’s free requests on OpenRouter were used up while connecting it.',
    title: ({ name }) => `Today’s free requests on ${name} are used up`,
    body: ({ wait }) => `They come back at ${wait}.`,
  },
  freeModelsBusy: {
    code: 'E227',
    cause: 'Every free OpenRouter model tried while connecting was busy, gone or broken.',
    title: ({ name }) => `${name}’s free models are busy right now`,
    body: () => 'Try again in a minute.',
  },
  claudeClosed: {
    code: 'E232',
    cause:
      'Nothing answered at the helper’s door: Claude’s desktop app is closed, or fillfree was removed from it.',
    title: () => 'Claude isn’t open',
    body: () =>
      'Open Claude on this computer, then try again. If it’s open already, add fillfree to it again in settings.',
  },
  claudeAway: {
    code: 'E233',
    cause: 'The helper is there, but no Claude session is asking it for questions.',
    title: () => 'Claude isn’t answering for fillfree',
    body: () => 'It’s open, but it was stopped or never started. Start it again in settings.',
  },
  claudeStopped: {
    code: 'E234',
    cause: 'A Claude session took the question, then went quiet.',
    title: () => 'Claude stopped partway',
    body: () => 'Your plan may have reached its limit. Claude’s own window says what happened.',
  },
  claudePassedOver: {
    code: 'E235',
    cause: 'The question was given to a Claude session twice, and answered neither time.',
    title: () => 'Claude didn’t answer that one',
    body: () => 'Try again.',
  },
  claudeForgot: {
    code: 'E236',
    cause:
      'The helper refused the key: fillfree was turned off there, or a newer file took its place.',
    title: () => 'Claude doesn’t know this fillfree any more',
    body: () => 'Add fillfree to Claude again in settings.',
  },
  claudeOlder: {
    code: 'E237',
    cause: 'The helper in Claude’s app is from an older fillfree, and can’t talk to this one.',
    title: () => 'Claude has an older fillfree',
    body: () => 'Add fillfree to Claude again in settings, and it’s put right.',
  },
  siteNotAllowed: {
    code: 'E501',
    cause: 'The person said no when the browser asked to let fillfree reach the AI’s site.',
    title: ({ name }) => `fillfree can’t reach ${name} yet`,
    body: ({ sites }) =>
      `Your browser asks before fillfree talks to ${sites}. Try again, and choose Allow.`,
  },
} as const satisfies Readonly<Record<string, AiErrorEntry>>;

export type AiErrorName = keyof typeof AI_ERRORS;

/**
 * A queued run's line where its AI stopped it, whichever of these it was: the code under it is
 * the failure's own, kept as the side panel showed it.
 */
export const AI_STOPPED_THE_RUN = 'Your AI couldn’t answer, so it stopped there.';
