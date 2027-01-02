import { Profile } from '../profiles/profile';
import type { FilesRepository } from '../files/files-repository';
import type { ProfilesRepository } from '../profiles/profiles-repository';
import type { SettingsRepository } from '../storage/settings';
import { parseResume } from './parse';
import { readResume } from './read';
import { RESUME_TEXT_LIMIT, type ResumeSummary } from './summary';
import { ERRORS } from '../errors/errors';
import { ResumeError, type ResumeLine } from './text';

const Content = Profile.omit({ id: true, createdAt: true, updatedAt: true, name: true });

export interface ImportDeps {
  profiles: ProfilesRepository;
  settings: SettingsRepository;
  /** Where the file itself is kept, to attach to applications later (SPEC 4.7). */
  files?: Pick<FilesRepository, 'keepResume'>;
  /**
   * The profile to read it into, as a new profile's "Another resume" is, leaving the one forms get
   * as it is. Left out, the one forms get.
   */
  into?: string;
  read?: (file: Blob) => Promise<ResumeLine[]>;
  now?: () => number;
}

/**
 * Reads a resume on this device into the profile in use (SPEC 4.1 and 4.2), or the one named, and
 * keeps its summary, and the file itself where there's somewhere to keep it. Another file replaces
 * what that profile holds, under the name it has now, and the file kept for it. With no profile to
 * read into, it makes one, and where none is in use, it's the one in use. A file that can't be read,
 * or that nothing of a resume is found in, throws its ResumeError and changes nothing.
 */
export async function importResume(
  file: File,
  { profiles, settings, files, into, read = readResume, now = Date.now }: ImportDeps,
): Promise<ResumeSummary> {
  const lines = await read(file);
  const parsed = parseResume(lines, { fileName: file.name });
  const { content, cut } = fitted(parsed.profile);
  if (isNobodys(content)) throw new ResumeError('unreadable', ERRORS.resumeMadeNoSense);
  const inUse = await settings.get('profileInUse');
  const target = into ?? inUse;
  const existing = target === null ? undefined : await profiles.get(target);
  const profile = existing
    ? await profiles.update(existing.id, (current) => ({ ...content, name: current.name }))
    : await profiles.create({ ...content, name: nameFor(content) });
  // Forms get this one where they get none that's kept: a profile named and gone since (deleted
  // in another tab) leaves the one they get alone.
  const inUseKept =
    inUse !== null &&
    (inUse === target ? existing !== undefined : (await profiles.get(inUse)) !== undefined);
  if (!inUseKept) await settings.set('profileInUse', profile.id);
  const summary: ResumeSummary = {
    fileName: file.name.slice(0, 255),
    size: file.size,
    readAt: now(),
    profileId: profile.id,
    counts: {
      roles: profile.experience.length,
      degrees: profile.education.length,
      skills: profile.skills.length,
    },
    unsure: [
      ...parsed.unsure,
      ...cut.map((field) => ({ field, reason: 'It was too long, so the end was left out' })),
    ],
  };
  // Kept for an AI connected later, to fill in what code missed (SPEC 4.1, step 3).
  await settings.set(
    'resumeText',
    lines
      .map(({ text }) => text)
      .join('\n')
      .slice(0, RESUME_TEXT_LIMIT),
  );
  await settings.set('resumeImport', summary);
  // The file itself, as given, for forms that ask for a resume. Read and kept are two things: a
  // file that couldn't be kept (too big, or the browser out of room) was still read.
  await files?.keepResume(profile.id, file).catch(() => undefined);
  return summary;
}

/** Whether nothing a resume says was found: no name, no way to reach them, no work, school or skill. */
const isNobodys = ({
  contact: { fullName, email, phone },
  experience,
  education,
  skills,
}: ReturnType<typeof Content.parse>): boolean =>
  [fullName, email, phone].every((each) => each === '') &&
  [experience, education, skills].every((each) => each.length === 0);

/**
 * The parsed resume cut to what a profile keeps. A long resume can go past a profile's limits (a
 * summary over 5,000 characters, a skills line the reader couldn't split); the values that do are
 * cut at the limit the schema reports, and named, so "check your profile" can say so. Anything else
 * wrong is fillfree's mistake, told to the person plainly.
 */
function fitted(profile: unknown): { content: ReturnType<typeof Content.parse>; cut: string[] } {
  const value: unknown = structuredClone(profile);
  const cut: string[] = [];
  // Each round cuts what's too long; a cut array can uncover nothing new, so a few rounds settle it.
  for (let round = 0; round < 4; round++) {
    const result = Content.safeParse(value);
    if (result.success) return { content: result.data, cut };
    const { issues } = result.error;
    if (!issues.every((issue) => issue.code === 'too_big')) break;
    for (const issue of issues) {
      cutAt(value, issue.path, Number(issue.maximum));
      const field = issue.path.join('.');
      if (!cut.includes(field)) cut.push(field);
    }
  }
  throw new ResumeError('unreadable', ERRORS.resumeMadeNoSense);
}

/** Cuts the string or list at `path` in `root` to `max`. */
function cutAt(root: unknown, path: readonly PropertyKey[], max: number): void {
  const key = path.at(-1);
  let parent: unknown = root;
  for (const step of path.slice(0, -1)) {
    parent = (parent as Record<PropertyKey, unknown> | undefined)?.[step];
  }
  if (key === undefined || typeof parent !== 'object' || parent === null) return;
  const holder = parent as Record<PropertyKey, unknown>;
  const current = holder[key];
  if (typeof current === 'string' || Array.isArray(current)) holder[key] = current.slice(0, max);
}

/** A first profile's name: the headline, else the latest role, else "my profile". */
function nameFor(content: { headline: string; experience: { title: string }[] }): string {
  const latest = content.experience[0]?.title ?? '';
  const name = [content.headline, latest].find((candidate) => candidate !== '') ?? 'my profile';
  return name.slice(0, 80);
}
