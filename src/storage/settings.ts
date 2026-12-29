import { z } from 'zod';
import { ConnectionListSchema } from '../ai/connection';
import { ASKS } from '../asks/asks';
import { NO_AI_CHOICES } from '../companies/no-ai-choice';
import { DAILY_CAP, DEFAULT_POLICY, MODES } from '../agent/policy';
import { AT_ONCE } from '../queue/at-once';
import { CalendarSetting, MOST_CALENDARS } from '../calendars/setting';
import { Employer } from '../feed/employer-board';
import { STARTER_EMPLOYERS } from '../feed/starter';
import { CountryCode } from '../bank/standing';
import { EVERYWHERE, LEFT_OUT, NOWHERE_SAID } from '../job-board/places';
import { TEMPLATE_IDS, type TemplateId } from '../documents/template-ids';
import { SavedSearches } from '../jobs/saved-searches';
import { QUESTION_KINDS, type QuestionKind } from '../questions/kind-names';
import { RESUME_TEXT_LIMIT, ResumeSummary } from '../resume/summary';
import { POLISHES, VoiceChoice } from '../writing/voice';
import type { AppDb } from './db';

/** A day as `dayOf` writes it: "2026-12-18". */
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const DashboardVisits = z.object({
  on: Day,
  last: z.number().int().nonnegative(),
  since: z.number().int().nonnegative().optional(),
});

/**
 * Every setting, its shape and its default. Settings are key-value rows, so a feature adds its own
 * setting here without a schema migration.
 */
const SETTINGS = {
  theme: { schema: z.enum(['system', 'light', 'dark']), fallback: 'system' },
  /**
   * Whether the anonymous daily totals are on in Chrome and Edge (SPEC 2.9): on from install, or,
   * in a build made with `WXT_TOTALS_OFF=true`, off until the person turns them on. Firefox's are
   * Firefox's own permission, and this isn't read there.
   */
  totalsOn: {
    schema: z.boolean(),
    // Read as it's asked for, never as the module loads, so a script outside a build can load it.
    get fallback() {
      return import.meta.env.WXT_TOTALS_OFF !== 'true';
    },
  },
  onboardingCompletedAt: { schema: z.number().int().nonnegative().nullable(), fallback: null },
  /** The onboarding step on screen, so leaving and coming back picks up there (SPEC 4.1). */
  onboardingStep: { schema: z.string().nullable(), fallback: null },
  /**
   * The questions "answer once" was told to ask when they come up (SPEC 4.1, step 5), by
   * `standingKey`, so its cards don't come back. A form still asks each one when it comes up.
   */
  answersAskLater: { schema: z.array(z.string()), fallback: [] },
  /**
   * The countries the person can already work in (SPEC 4.1, step 5), by code, in the order they
   * listed them, each with its work answer on the answers shelf. Null until they say, empty when
   * they name none.
   */
  workIn: { schema: z.array(CountryCode).nullable(), fallback: null },
  /** The onboarding steps the person finished, for the top bar and "finish setting up". */
  onboardingDone: { schema: z.array(z.string()), fallback: [] },
  /** "Finish setting up" put away from the side panel; the dashboard's stays (DESIGN 7). */
  setupHiddenInPanel: { schema: z.boolean(), fallback: false },
  /** The AIs the person connected (SPEC 2.3); their keys are in the secret store. */
  aiConnections: { schema: ConnectionListSchema, fallback: [] },
  /** The connection fillfree uses unless a task needs another. */
  defaultConnection: { schema: z.string().nullable(), fallback: null },
  /**
   * When each connection's used-up free allowance comes back, by its id (SPEC 4.9's "Running
   * out"), so every fillfree page and the background pass it by until then.
   */
  aiSpent: {
    schema: z.record(z.string().max(200), z.number().int().nonnegative()),
    fallback: {},
  },
  /**
   * How many requests a day each connection's free allowance holds, by its id, where its provider
   * named it as it refused (SPEC 4.9's "Show what's left"): Gemini shows its limits nowhere else.
   */
  aiLimits: {
    schema: z.record(z.string().max(200), z.number().int().positive()),
    fallback: {},
  },
  /** OpenAI's "You're using your ChatGPT plan" shows after the first sign-in only. */
  chatGptPlanNoticeShown: { schema: z.boolean(), fallback: false },
  /** The asks fillfree has made for itself, each shown once ever (SPEC 4.16). */
  asksShown: { schema: z.array(z.enum(ASKS)), fallback: [] },
  /**
   * The panel's LinkedIn states the person has used: a job's "Read Easy Apply" or "Save this job",
   * a person's "Add them". Once used, the state no longer explains itself.
   */
  linkedInUsed: { schema: z.array(z.enum(['job', 'person'])), fallback: [] },
  /**
   * Whether the person has filled a form or saved a job from the panel: once they have, its
   * opening card beside no job no longer explains itself (DESIGN 7).
   */
  formUsed: { schema: z.boolean(), fallback: false },
  /**
   * Whether the person has pressed the agent's button beside a form: once they have, its name says
   * what it does, and the line under it no longer explains it (DESIGN 7).
   */
  agentUsed: { schema: z.boolean(), fallback: false },
  /** The resume onboarding read, if any: its profile, counts and what's unsure (SPEC 4.1). */
  resumeImport: { schema: ResumeSummary.nullable(), fallback: null },
  /**
   * The profile forms get (SPEC 4.2): the one the first resume was read into, until the person
   * picks another. Kept apart from `resumeImport`, the last resume read, as a resume can be read
   * into a profile that isn't the one in use.
   */
  profileInUse: { schema: z.string().min(1).nullable(), fallback: null },
  /**
   * That resume's text, in reading order, kept on this device so an AI connected later can fill in
   * what code missed (SPEC 4.1, step 3). The next resume replaces it.
   */
  resumeText: { schema: z.string().max(RESUME_TEXT_LIMIT).nullable(), fallback: null },
  /**
   * The template every profile's resume is set in on the Documents page (SPEC 4.5): Plain until
   * the person picks another. One for every profile, as most people want one look.
   */
  resumeTemplate: { schema: z.enum(TEMPLATE_IDS), fallback: 'plain' as TemplateId },
  /** How far the agent goes by itself (SPEC 4.9): "review before submit" until the person says. */
  agentMode: { schema: z.enum(MODES), fallback: DEFAULT_POLICY.mode },
  /**
   * Whether the person has had fillfree fill a form, or its agent apply, before: from then on,
   * "What goes in" folds what it takes from their contact details into one row (DESIGN 7).
   */
  filledBefore: { schema: z.boolean(), fallback: false },
  /**
   * The employers whose own boards the feed reads (SPEC 4.3), each on its board: the starter set
   * until the person changes it, and theirs once they do, none included.
   */
  feedEmployers: { schema: z.array(Employer).max(500), fallback: STARTER_EMPLOYERS },
  /**
   * The countries whose jobs the person sees on the job board (SPEC 4.3b), by code, in the order they
   * chose them; jobs that say nowhere are a choice of their own, and so is everywhere, with any left
   * out of it after it. Null until they say, which is everywhere.
   */
  boardPlaces: {
    schema: z
      .array(
        z.union([CountryCode, z.literal([NOWHERE_SAID, EVERYWHERE]), z.string().regex(LEFT_OUT)]),
      )
      .nullable(),
    fallback: null,
  },
  /**
   * When the job board's files were written that they last looked at: a job found after it is new.
   */
  boardSeenAt: { schema: z.number().int().nonnegative(), fallback: 0 },
  /** The same of Startup Jobs' jobs, which this browser reads at a time of their own. */
  startupJobsSeenAt: { schema: z.number().int().nonnegative(), fallback: 0 },
  /** When the person last looked at the feed: a job first kept after it is new (SPEC 4.3). */
  feedSeenAt: { schema: z.number().int().nonnegative(), fallback: 0 },
  /** The searches the person saved on the Jobs page (SPEC 4.3), in the order they saved them. */
  savedSearches: { schema: SavedSearches, fallback: [] },
  /** When the feed last read each source, by its key (`Source.key`), so each keeps its pace. */
  feedReadAt: {
    schema: z.record(z.string().max(200), z.number().int().nonnegative()),
    fallback: {},
  },
  /**
   * Whether the agent's queue is applying (SPEC 4.9): from the person's Start until their Stop,
   * or until nothing in it is waiting or under way.
   */
  queueOn: { schema: z.boolean(), fallback: false },
  /**
   * From when the queue's summing up counts (SPEC 4.9): the person's Start, and after each
   * summing up, its own time, so an application carried on after one isn't counted again.
   */
  queueCountsFrom: { schema: z.number().int().nonnegative(), fallback: 0 },
  /**
   * Till when the queue is held, as every free AI's allowance is used up (SPEC 4.9's "Running
   * out"): nothing new starts before then, and it carries on once the first comes back.
   */
  queueHeldUntil: { schema: z.number().int().nonnegative(), fallback: 0 },
  /**
   * The kinds of question the person said not to ask about again ("don't ask me this kind again",
   * SPEC 4.14): no capture card opens for one, after a restart too.
   */
  notAskedKinds: {
    schema: z.array(z.enum(QUESTION_KINDS)).max(QUESTION_KINDS.length),
    fallback: [] as QuestionKind[],
  },
  /** How many queued applications run at once (SPEC 4.9): two until the person chooses. */
  queueAtOnce: {
    schema: z.number().int().min(AT_ONCE.least).max(AT_ONCE.most),
    fallback: AT_ONCE.usual,
  },
  /** The most applications the agent may send by itself in a day, in auto-submit (SPEC 4.9). */
  agentDailyCap: {
    schema: z.number().int().min(DAILY_CAP.least).max(DAILY_CAP.most),
    fallback: DEFAULT_POLICY.dailyCap,
  },
  /**
   * When the agent sent each application the person has deleted since, for a day or two: a send
   * still counts toward the day's cap once its record is gone.
   */
  deletedSends: { schema: z.array(z.number().int().nonnegative()), fallback: [] as number[] },
  /**
   * What the person chose of how fillfree writes as them, a trait at a time (SPEC 4.14; DESIGN 7,
   * "How fillfree writes as you"): each wins over what their writing shows, until they let
   * fillfree work it out again.
   */
  voiceChosen: { schema: VoiceChoice, fallback: {} as VoiceChoice },
  /** How much fillfree changes their words in an answer (SPEC 4.14): "Polish it" until they say. */
  writingPolish: { schema: z.enum(POLISHES), fallback: POLISHES[0] },
  /**
   * How many questions' cards have shown two versions to pick from (DESIGN 6, "Two versions, the
   * first three times"): from three on, every draft is one.
   */
  twoVersionsShown: { schema: z.number().int().min(0), fallback: 0 },
  /**
   * What the person chose where an employer asks them not to use AI (SPEC 2.4), by company as
   * `companyKey` reads its name: to write their answers themselves, or to use their AI anyway.
   */
  noAiChoices: {
    schema: z.record(z.string().max(200), z.enum(NO_AI_CHOICES)),
    fallback: {} as Partial<Record<string, (typeof NO_AI_CHOICES)[number]>>,
  },
  /**
   * The calendars interviews are read from (SPEC 4.12; DESIGN 7, "Interviews"), in the order they
   * were added. Their addresses are in the secret store, never here.
   */
  calendars: { schema: z.array(CalendarSetting).max(MOST_CALENDARS), fallback: [] },
  /**
   * Whether a notification reminds the person of their next steps on the day they're due (SPEC
   * 4.11; DESIGN 7, "Next steps, reminders and a weekly goal"): on until they turn it off.
   */
  remindersOn: { schema: z.boolean(), fallback: true },
  /** The last day whose reminder went, as `dayOf` writes it, so each day's goes once. */
  remindedOn: {
    schema: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
    fallback: '',
  },
  /**
   * How many applications a week the person means to send, as the goal on the Applications page
   * says it (SPEC 4.11; DESIGN 7): a whole number from 1 to 100, as its field takes, or none.
   */
  weeklyGoal: { schema: z.number().int().min(1).max(100).nullable(), fallback: null },
  /**
   * The dashboard's visits, by the day (DESIGN 7, "What changed since the last visit, on Jobs"):
   * the day of the latest, as `dayOf` writes it, when it was last open, and when it was last open
   * on a day before that one, which what came since is counted from. None before the first.
   */
  dashboardVisits: { schema: DashboardVisits.nullable(), fallback: null },
} as const;

type SettingsSpec = typeof SETTINGS;
export type SettingKey = keyof SettingsSpec;
export type Settings = { [K in SettingKey]: z.infer<SettingsSpec[K]['schema']> };

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

/** The default for `key`. A test checks every default against its own schema. */
export function settingDefault<K extends SettingKey>(key: K): Settings[K] {
  return SETTINGS[key].fallback as Settings[K];
}

/** Whether `value` is a valid value for `key`. */
export function isValidSetting(key: SettingKey, value: unknown): boolean {
  return SETTINGS[key].schema.safeParse(value).success;
}

/** Typed access to the settings table. Values are validated on the way in and on the way out. */
export class SettingsRepository {
  constructor(private readonly db: AppDb) {}

  /** The stored value, or the default when it is unset or no longer has a valid shape. */
  async get<K extends SettingKey>(key: K): Promise<Settings[K]> {
    const row = await this.db.settings.get(key);
    return row === undefined ? settingDefault(key) : parse(key, row.value);
  }

  async getAll(): Promise<Settings> {
    const rows = await this.db.settings.bulkGet(SETTING_KEYS);
    const entries = SETTING_KEYS.map((key, i) => {
      const row = rows[i];
      return [key, row === undefined ? settingDefault(key) : parse(key, row.value)];
    });
    return Object.fromEntries(entries) as Settings;
  }

  /** Stores `value`. Throws a ZodError, and writes nothing, when it doesn't match the setting. */
  async set<K extends SettingKey>(key: K, value: Settings[K]): Promise<void> {
    const valid: unknown = SETTINGS[key].schema.parse(value);
    await this.db.settings.put({ key, value: valid });
  }

  /**
   * Changes a setting from what's stored now, in one transaction, so a change made meanwhile in
   * another fillfree page is never overwritten. Resolves with the new value.
   */
  async update<K extends SettingKey>(
    key: K,
    change: (current: Settings[K]) => Settings[K],
  ): Promise<Settings[K]> {
    return this.db.transaction('rw', this.db.settings, async () => {
      const next = change(await this.get(key));
      await this.set(key, next);
      return next;
    });
  }
}

function parse<K extends SettingKey>(key: K, value: unknown): Settings[K] {
  const result = SETTINGS[key].schema.safeParse(value);
  return result.success ? (result.data as Settings[K]) : settingDefault(key);
}
