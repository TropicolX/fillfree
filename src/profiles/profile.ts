import { z } from 'zod';

/** A year, or a year and month, the way resumes give dates: "2021" or "2021-04". */
export const PartialDate = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'Use a year (2021) or a year and month (2021-04).');

const id = z.string().min(1);
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).default('');

/** The longest a line of a job, a project or a school may be. */
export const LONGEST_LINE = 1000;
/** The longest a job's or a project's summary may be. */
export const LONGEST_ITEM_SUMMARY = 2000;
/** The longest the profile's own summary may be. */
export const LONGEST_SUMMARY = 5000;
const date = PartialDate.nullable().default(null);
const bullets = (max: number) => z.array(text(LONGEST_LINE).min(1)).max(max).default([]);

export const LinkKind = z.enum(['linkedin', 'github', 'portfolio', 'website', 'other']);

export const ProfileLink = z.object({
  id,
  kind: LinkKind,
  label: optionalText(80),
  url: text(2048).min(1),
});

export const Experience = z.object({
  id,
  company: text(200),
  title: text(200),
  location: optionalText(200),
  start: date,
  end: date,
  /** Still in this role; `end` is then null. */
  current: z.boolean().default(false),
  summary: optionalText(LONGEST_ITEM_SUMMARY),
  highlights: bullets(30),
});

export const Education = z.object({
  id,
  institution: text(200),
  degree: optionalText(200),
  field: optionalText(200),
  start: date,
  end: date,
  grade: optionalText(100),
  highlights: bullets(20),
});

export const Skill = z.object({ id, name: text(100).min(1), category: optionalText(100) });

export const Project = z.object({
  id,
  name: text(200).min(1),
  url: optionalText(2048),
  summary: optionalText(LONGEST_ITEM_SUMMARY),
  highlights: bullets(20),
  start: date,
  end: date,
});

export const Certification = z.object({
  id,
  name: text(200).min(1),
  issuer: optionalText(200),
  date,
  url: optionalText(2048),
  credentialId: optionalText(200),
});

export const Language = z.object({ id, name: text(100).min(1), proficiency: optionalText(100) });

export const ContactDetails = z
  .object({
    fullName: optionalText(200),
    email: optionalText(320),
    phone: optionalText(50),
    location: z
      .object({
        city: optionalText(120),
        region: optionalText(120),
        country: optionalText(120),
        postalCode: optionalText(20),
      })
      .prefault({}),
  })
  .prefault({});

/**
 * One resume profile (SPEC 4.2). People keep one per kind of role they're after. Everything except
 * the name is optional, so a new profile starts empty and fills in as the user edits or imports.
 * Tailoring may rephrase and reorder this content but never add to it (SPEC 2.4).
 */
export const Profile = z.object({
  id,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  name: text(80).min(1, 'Give this profile a name.'),
  contact: ContactDetails,
  headline: optionalText(200),
  summary: optionalText(LONGEST_SUMMARY),
  links: z.array(ProfileLink).max(20).default([]),
  experience: z.array(Experience).max(100).default([]),
  education: z.array(Education).max(50).default([]),
  skills: z.array(Skill).max(300).default([]),
  projects: z.array(Project).max(100).default([]),
  certifications: z.array(Certification).max(100).default([]),
  languages: z.array(Language).max(30).default([]),
});

export type Profile = z.infer<typeof Profile>;
/** What creating a profile takes: a name, and any of the rest. */
export type ProfileInput = Omit<z.input<typeof Profile>, 'id' | 'createdAt' | 'updatedAt'>;
