import { DOT } from '../../lib/text';
/**
 * Onboarding's screens, in order (SPEC 4.1), each at its own address (`#/resume`), so the browser's
 * back button goes back a step. Screens 2 to 8 are the six numbered steps of the top bar; the
 * practice run and its result share step 6.
 */
export const STEPS = [
  { id: 'welcome' },
  { id: 'resume', number: 1, name: 'Your resume' },
  { id: 'ai', number: 2, name: 'Your AI' },
  { id: 'profile', number: 3, name: 'Your details' },
  { id: 'answers', number: 4, name: 'Your answers' },
  { id: 'pin', number: 5, name: 'Your toolbar' },
  { id: 'practice', number: 6, name: 'A practice form' },
  { id: 'practice-done', number: 6, name: 'A practice form' },
  { id: 'set' },
] as const;

export type Step = (typeof STEPS)[number];
export type StepId = Step['id'];

/** How many numbered steps the top bar shows. */
export const NUMBERED = 6;

/** The step an address names (`#/ai`), if it names one. */
export function stepOf(hash: string): StepId | undefined {
  const name = hash.replace(/^#\/?/, '');
  return STEPS.find(({ id }) => id === name)?.id;
}

export const addressOf = (step: StepId): string => `#/${step}`;

/**
 * In onboarding's address when settings opened it to connect an AI: the AI step then leads back
 * to settings, not on through setup.
 */
export const FROM_SETTINGS = 'from=settings';

/**
 * In onboarding's address when the Profiles page opened it to add a resume: the resume, then
 * "check your profile", then back to Profiles.
 */
export const FROM_PROFILES = 'from=profiles';

/**
 * In onboarding's address when the Documents page opened it to add a resume: the resume, then
 * "check your profile", then back to Documents.
 */
export const FROM_DOCUMENTS = 'from=documents';

/** Where a visit from Profiles reads the resume, and which profile Profiles shows after it. */
const PROFILE = 'profile';

/** A profile's id from an address, where there's one. */
const named = (id: string | null) => (id === null || id === '' ? undefined : id);

/**
 * Onboarding's resume step on a visit from Profiles: read into `profileId` where given, as for a
 * new profile's "Another resume", else into the one forms get.
 */
export const resumeVisit = (profileId?: string): `/onboarding.html${string}` =>
  `/onboarding.html?${FROM_PROFILES}${
    profileId === undefined ? '' : `&${PROFILE}=${encodeURIComponent(profileId)}`
  }#/resume`;

/** Onboarding's resume step on a visit from Documents, read into the one forms get. */
export const DOCUMENTS_RESUME_VISIT = `/onboarding.html?${FROM_DOCUMENTS}#/resume`;

/** The profile a visit from Profiles reads a resume into, from its address; else nothing. */
export function visitInto(search: string): string | undefined {
  const query = new URLSearchParams(search);
  if (query.get('from') !== 'profiles') return undefined;
  return named(query.get(PROFILE));
}

/** The Profiles page, showing `profileId` first where given, as a visit that read into it ends. */
export const profilesShowing = (profileId?: string): `/dashboard.html${string}` =>
  `/dashboard.html${
    profileId === undefined ? '' : `?${PROFILE}=${encodeURIComponent(profileId)}`
  }#/profiles`;

/** The profile the Profiles page shows first, from the dashboard's address; else nothing. */
export const shownFirst = (search: string): string | undefined =>
  named(new URLSearchParams(search).get(PROFILE));

/**
 * The dashboard's page that opened onboarding for a visit, from its address's query: a visit
 * leads back there and leaves setup where it was. Nothing, for setup itself.
 */
export function visitFrom(search: string): 'settings' | 'profiles' | 'documents' | undefined {
  const from = new URLSearchParams(search).get('from');
  return from === 'settings' || from === 'profiles' || from === 'documents' ? from : undefined;
}

/** The step after `step`, or undefined after the last. */
export function nextStep(step: StepId): StepId | undefined {
  return STEPS[STEPS.findIndex(({ id }) => id === step) + 1]?.id;
}

/** The step before `step`, or undefined before the first. */
export function stepBefore(step: StepId): StepId | undefined {
  return STEPS[STEPS.findIndex(({ id }) => id === step) - 1]?.id;
}

/** Whether `current` comes after `step`. */
export const isAfter = (step: StepId, current: StepId): boolean =>
  STEPS.findIndex(({ id }) => id === current) > STEPS.findIndex(({ id }) => id === step);

/** The six numbered steps, once each, in order. */
export const NUMBERED_STEPS = STEPS.filter(
  (step): step is Extract<Step, { number: number }> =>
    'number' in step && step.id !== 'practice-done',
);

export type NumberedStep = (typeof NUMBERED_STEPS)[number];

/**
 * The top bar's six segments on `current`: current for this one, finished or not, so the bar always
 * shows where the person is; done for each other finished step; and upcoming for the rest.
 */
export function segmentsOn(
  current: StepId,
  done: readonly string[],
): ('done' | 'current' | 'upcoming')[] {
  const here = STEPS.find(({ id }) => id === current);
  const number = here && 'number' in here ? here.number : 0;
  return NUMBERED_STEPS.map((step) =>
    step.number === number ? 'current' : done.includes(step.id) ? 'done' : 'upcoming',
  );
}

/** Where a numbered step's segment sits in the bar, counting from 0. */
export function segmentOf(step: StepId): number | undefined {
  const here = STEPS.find(({ id }) => id === step);
  return here && 'number' in here ? here.number - 1 : undefined;
}

/** The numbered steps not finished yet, for "finish setting up". */
export const unfinished = (done: readonly string[]) =>
  NUMBERED_STEPS.filter(({ id }) => !done.includes(id));

/**
 * Each numbered step as a thing to do, "finish setting up"'s next step, in So far's verbs (DESIGN
 * 7, "Finish setting up" in the side panel).
 */
export const TO_DO: Readonly<Record<NumberedStep['id'], string>> = {
  resume: 'Add your resume',
  ai: 'Pick your AI',
  profile: 'Check your details',
  answers: 'Answer the usual questions',
  pin: 'Pin fillfree',
  practice: 'Watch a practice form fill',
  // Its result, which shares step 6.
  'practice-done': 'Watch a practice form fill',
};

/** What each is for, said where it's the one to do next in the side panel. */
export const WHAT_FOR: Readonly<Record<NumberedStep['id'], string>> = {
  resume: 'Forms are filled from it.',
  ai: 'It writes the answers that need words.',
  profile: 'So what goes in is right.',
  answers: 'Asked once, not on every form.',
  pin: 'So it’s one press away on a job.',
  practice: 'See it fill a made-up form.',
  'practice-done': 'See it fill a made-up form.',
};

/**
 * The step "finish setting up" opens, the same in the panel and on the dashboard: the one the
 * person left, or, that one finished, the next one after it not finished, or the first one not
 * finished, as onboarding picks up where they left off. None once every step is finished.
 */
export function nextToFinish(
  left: StepId | undefined,
  done: readonly string[],
): NumberedStep | undefined {
  const steps = unfinished(done);
  const from = (left === undefined ? undefined : segmentOf(left)) ?? 0;
  return steps.find(({ number }) => number - 1 >= from) ?? steps[0];
}

/** How far setup has come: "2 of 6 done", or, with none done, how much there is. */
export function setupCount(done: readonly string[]): string {
  const count = NUMBERED_STEPS.filter(({ id }) => done.includes(id)).length;
  return count === 0
    ? `${String(NUMBERED)} steps, a couple of minutes`
    : `${String(count)} of ${String(NUMBERED)} done`;
}

/** Where a numbered step is, in words for the top bar ("2 of 6 · Your AI"). */
export function stepWords(step: StepId): string | undefined {
  const found = STEPS.find(({ id }) => id === step);
  return found && 'number' in found
    ? `${String(found.number)} of ${String(NUMBERED)}${DOT}${found.name}`
    : undefined;
}
