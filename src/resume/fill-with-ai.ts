import type { Task } from '../ai/run-task';
import { Profile, Skill } from '../profiles/profile';
import type { ProfilesRepository } from '../profiles/profiles-repository';
import type { SettingsRepository } from '../storage/settings';
import { asksFor, checkedFills, FILLED_BY_AI, fillTask, type Ask, type Fill } from './ai-fill';
import type { Unsure } from './parse';

/*
 * The model's fill, put into the profile (SPEC 4.1, step 3). What the person's
 * AI fills goes in only where the profile still holds what code read, so nothing the person
 * changed is overwritten, and each part it fills is marked for "check your profile".
 */

type Dated = Profile['experience'][number] | Profile['education'][number];

/** The entry a field names by its id, and which part of it: `experience.experience-1.title`. */
function entryOf(profile: Profile, field: string): { entry: Dated; part: string } | undefined {
  const named = /^(experience|education)\.(.+)\.([a-z]+)$/.exec(field);
  if (!named) return undefined;
  const [, list = '', id, part = ''] = named;
  const entry = (profile[list as 'experience' | 'education'] as Dated[]).find(
    (each) => each.id === id,
  );
  return entry && { entry, part };
}

/**
 * A schema issue's path as fills name parts: the schema counts a role or degree by its place
 * (`experience.0.title`), and fills name it by its id (`experience.experience-0.title`).
 */
function fieldAt(profile: Profile, path: readonly PropertyKey[]): string {
  const [list, index, ...rest] = path;
  const entry =
    (list === 'experience' || list === 'education') && typeof index === 'number'
      ? profile[list][index]
      : undefined;
  return (entry ? [list, entry.id, ...rest] : path).map(String).join('.');
}

/** Whether a field is a role's or degree's that the profile no longer has. */
const gone = (profile: Profile, field: string) =>
  /^(experience|education)\./.test(field) && entryOf(profile, field) === undefined;

/** What a field holds now, to tell whether the person changed it since code read it. */
function partOf(profile: Profile, field: string): string {
  if (field === 'contact.fullName') return profile.contact.fullName;
  if (field === 'headline' || field === 'summary') return profile[field];
  const found = entryOf(profile, field);
  if (!found) return '';
  const { entry, part } = found;
  if (part === 'start' || part === 'end') {
    return JSON.stringify([entry.start, entry.end, 'current' in entry && entry.current]);
  }
  const value = (entry as Record<string, unknown>)[part];
  return typeof value === 'string' ? value : '';
}

/** Writes one fill's value into `profile`. */
function write(profile: Profile, { field, value }: Fill): void {
  if (field === 'contact.fullName') profile.contact.fullName = value;
  else if (field === 'headline' || field === 'summary') profile[field] = value;
  else if (field === 'skills') {
    const ids = new Set(profile.skills.map(({ id }) => id));
    let id = profile.skills.length;
    while (ids.has(`skill-${String(id)}`)) id++;
    profile.skills.push({ id: `skill-${String(id)}`, name: value, category: '' });
  } else {
    const found = entryOf(profile, field);
    if (!found) return;
    const { entry, part } = found;
    const record = entry as Record<string, unknown>;
    if (part === 'end') {
      record['end'] = value === 'present' ? null : value;
      if ('current' in entry) record['current'] = value === 'present';
    } else record[part] = value;
  }
}

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** Whether `start` comes after `end`, to the coarser of the two: "2019-03" isn't after "2019". */
function backwards(start: string | null, end: string | null): boolean {
  if (start === null || end === null) return false;
  const length = Math.min(start.length, end.length);
  return start.slice(0, length) > end.slice(0, length);
}

/**
 * `current` with the fills written in, where it still holds what `before` held: the person may have
 * changed a part, or removed its entry, while the AI read. A start after its end goes back as it
 * was, and so does a value the profile can't hold. Gives back the fills that went in.
 */
export function applyFills(
  before: Profile,
  current: Profile,
  fills: readonly Fill[],
): { profile: Profile; applied: Fill[] } {
  let placed = fills.flatMap((fill) => {
    const at = fill.field;
    if (gone(current, at)) return [];
    const fits =
      at === 'skills'
        ? Skill.shape.name.safeParse(fill.value).success &&
          !current.skills.some(({ name }) => plain(name) === plain(fill.value))
        : partOf(before, at) === partOf(current, at);
    return fits ? [{ fill, at }] : [];
  });
  for (let round = 0; round < 3; round++) {
    const profile = structuredClone(current);
    for (const { fill, at } of placed) write(profile, { ...fill, field: at });
    const reversed = [...profile.experience, ...profile.education].filter(({ start, end }) =>
      backwards(start, end),
    );
    const wrong = new Set(
      placed
        .filter(({ at }) => {
          const found = entryOf(profile, at);
          return found !== undefined && reversed.includes(found.entry);
        })
        .map(({ at }) => at),
    );
    const checked = Profile.safeParse(profile);
    if (checked.success && wrong.size === 0) {
      return { profile: checked.data, applied: placed.map(({ fill }) => fill) };
    }
    for (const issue of checked.success ? [] : checked.error.issues) {
      const path = fieldAt(profile, issue.path);
      for (const { at } of placed) if (path.startsWith(at)) wrong.add(at);
    }
    placed = placed.filter(({ at }) => !wrong.has(at));
  }
  return { profile: current, applied: [] };
}

/** The doubts after the fill: each part it filled is marked as the AI's, in place of code's doubt. */
export function unsureAfter(
  unsure: readonly Unsure[],
  asks: readonly Ask[],
  applied: readonly Fill[],
): Unsure[] {
  const filled = new Set(
    asks
      .filter(({ fields }) => applied.some(({ field }) => fields.includes(field)))
      .map(({ marks }) => marks),
  );
  const kept = unsure.map((entry) =>
    filled.has(entry.field) ? { field: entry.field, reason: FILLED_BY_AI } : entry,
  );
  const added = [...filled]
    .filter((field) => !unsure.some((entry) => entry.field === field))
    .map((field) => ({ field, reason: FILLED_BY_AI }));
  return [...kept, ...added];
}

export interface FillDeps {
  profiles: ProfilesRepository;
  settings: SettingsRepository;
  /** Runs the task on the person's AI, as runTask does with their connections, or throws. */
  run: (task: Task<Fill[]>) => Promise<Fill[]>;
  now?: () => number;
}

/**
 * Has the person's AI fill in what code missed in the resume onboarding read, once per resume.
 * Resolves with how many parts it filled: none when there's no resume, nothing to ask, or it ran
 * for this resume already. A failure throws, and leaves it to run another time.
 */
export async function fillWithAi({
  profiles,
  settings,
  run,
  now = Date.now,
}: FillDeps): Promise<number> {
  const [summary, text] = await Promise.all([
    settings.get('resumeImport'),
    settings.get('resumeText'),
  ]);
  if (summary === null || text === null || summary.aiFilledAt !== undefined) return 0;
  const before = await profiles.get(summary.profileId);
  if (!before) return 0;
  const asks = asksFor(before, summary.unsure);
  const fills = asks.length === 0 ? [] : checkedFills(text, asks, await run(fillTask(text, asks)));
  let applied: Fill[] = [];
  let skills = before.skills.length;
  if (fills.length > 0) {
    const after = await profiles.update(before.id, (current) => {
      const result = applyFills(before, current, fills);
      applied = result.applied;
      return result.profile;
    });
    skills = after.skills.length;
  }
  // A resume read again while the AI was reading has a summary of its own: leave that one be.
  await settings.update('resumeImport', (stored) =>
    stored?.readAt === summary.readAt
      ? {
          ...stored,
          counts: { ...stored.counts, skills },
          unsure: unsureAfter(stored.unsure, asks, applied),
          aiFilledAt: now(),
        }
      : stored,
  );
  return applied.length;
}
