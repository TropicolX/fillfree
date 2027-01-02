/*
 * The names a report can count under, and the most one report can add to each (SPEC 2.9). A report
 * holds an install's totals since it last sent one: a day's, or a few days' after a send that
 * failed. So each cap allows about a week of heavy use, and a made-up report can't add much more.
 *
 * This file imports nothing, so the extension's own tests can check that every name it counts is
 * one taken here.
 */

/** Setup's steps (SPEC 4.1), as the extension names them. */
export const STEP_IDS = [
  'welcome',
  'resume',
  'ai',
  'profile',
  'answers',
  'pin',
  'practice',
  'practice-done',
  'set',
] as const;

/** The kinds of AI a person can connect. */
export const AI_KINDS = [
  'chatgpt',
  'desktop',
  'gemini',
  'chrome-ai',
  'ollama',
  'lm-studio',
  'local',
  'openai',
  'anthropic',
  'openrouter',
  'compatible',
] as const;

/** The application sites, by the names an error report gives them. */
export const SITES = [
  'Workday',
  'Greenhouse',
  'Lever',
  'Ashby',
  'LinkedIn',
  'another site',
] as const;

/**
 * fillfree's released versions. A report's version is counted under its own name only when it's
 * one of these, and as `version: other` when not, so a made-up version can't add a name of its own.
 * The extension's tests fail on a version in its package.json that isn't here.
 */
export const VERSIONS = ['0.1.0'] as const;

/** The name a report's version is counted under. */
export const versionName = (version: string) =>
  (VERSIONS as readonly string[]).includes(version) ? `version: ${version}` : 'version: other';

/** An install counts each of setup's names once, ever. */
const ONCE = 1;

/** The agent sends at most 50 a day, and a person sends their own besides. */
const APPLICATIONS = 500;
const INTERVIEWS_OR_OFFERS = 100;
const FILLS = 1_000;
/** A thousand fills of 50 fields each. */
const FIELDS = 50_000;
/** The same error, shown again and again. */
const ERRORS = 1_000;

const capped = (names: readonly string[], most: number) =>
  names.map((name) => [name, most] as const);

const FIXED = new Map<string, number>([
  ['applications sent', APPLICATIONS],
  ['interviews', INTERVIEWS_OR_OFFERS],
  ['offers', INTERVIEWS_OR_OFFERS],
  ...capped(
    STEP_IDS.flatMap((id) => [`setup reached: ${id}`, `setup finished: ${id}`]),
    ONCE,
  ),
  ...capped(['resume read', 'resume not read', 'resume skipped'], ONCE),
  ...capped(
    AI_KINDS.map((kind) => `AI connected: ${kind}`),
    ONCE,
  ),
  ...capped(
    SITES.flatMap((site) => [`fills started: ${site}`, `fills finished: ${site}`]),
    FILLS,
  ),
  ...capped(
    SITES.flatMap((site) => [`fields filled: ${site}`, `fields left: ${site}`]),
    FIELDS,
  ),
]);

/** An error by its code, alone or on a site: any code of the extension's form, E and 3 digits. */
const ERROR = new RegExp(`^error E\\d{3}(?: on (?:${SITES.join('|')}))?$`, 'u');

/**
 * The most one report can add under `name`, or undefined for a name not taken here, which a
 * report's reader drops.
 */
export function mostFor(name: string): number | undefined {
  return FIXED.get(name) ?? (ERROR.test(name) ? ERRORS : undefined);
}
